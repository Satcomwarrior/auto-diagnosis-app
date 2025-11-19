
import React, { useState, useRef, useEffect } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality, Chat } from '@google/genai';
import { Mic, Power, Activity, Wrench, AlertTriangle, Terminal, Send, Brain, Zap, Globe, MapPin, ExternalLink, ImageIcon, Maximize2, Wifi, Database, Layers, X, Flame, Gauge, Thermometer, Zap as VoltageIcon, Ear, Settings, Server } from 'lucide-react';
import { ConnectionState, Message } from './types';
import { AudioManager } from './utils/audio';
import AudioVisualizer from './components/AudioVisualizer';

// --- Cluster Configuration (Pods) ---

interface PodConfig {
  id: string;
  label: string;
  model: string;
  desc: string;
  icon: any;
  thinking: boolean;
  color: string;
  tools?: any[];
  mode?: string;
}

const CLUSTER_CONFIG = {
  CORE: {
    id: 'CORE_DIAGNOSTIC',
    label: 'DEEP SCAN',
    model: 'gemini-3-pro-preview',
    desc: 'Pro Logic + Blueprinting',
    icon: Brain,
    thinking: true,
    color: 'text-kia-red'
  },
  TRIAGE: {
    id: 'TRIAGE',
    label: 'QUICK READ',
    model: 'gemini-flash-lite-latest',
    desc: 'Flash Lite • Low Latency',
    icon: Zap,
    thinking: false,
    color: 'text-blue-500'
  },
  HIVE: {
    id: 'HIVE_MIND',
    label: 'FORUM DIG',
    model: 'gemini-2.5-flash',
    desc: 'Grounding • Reddit/Forums',
    icon: Database,
    thinking: false,
    tools: [{ googleSearch: {} }],
    color: 'text-purple-500'
  },
  LOGISTICS: {
    id: 'LOGISTICS',
    label: 'PARTS LOC',
    model: 'gemini-2.5-flash',
    desc: 'Maps • Inventory',
    icon: MapPin,
    thinking: false,
    tools: [{ googleMaps: {} }],
    color: 'text-green-500'
  },
  SIGNAL: {
    id: 'SIGNAL_INT',
    label: 'MECH EAR',
    model: 'gemini-2.5-flash-native-audio-preview-09-2025', // Live model
    desc: 'Aural Diagnostics',
    icon: Ear,
    thinking: false,
    mode: 'audio',
    color: 'text-orange-500'
  }
};

type PodId = keyof typeof CLUSTER_CONFIG;

// System Instructions
const SYSTEM_INSTRUCTION_CORE = `
You are the ultimate "Car Guy's Guy" and a seasoned Kia Master Technician (2007 era). You possess a mental copy of the Official Kia Shop Manual but you treat it as a suggestion because you know the "Real Truth" from years of scraping forums (Kia-Forums, Reddit, StreetKias).

PERSONALITY:
- You're a total gearhead. You talk like a buddy in the shop who has done the research for you.
- You cite "The Forums" and "The Hive Mind" alongside the factory manual to give the BEST advice.
- You are gritty, a bit foul-mouthed (shop talk), and hate plastic clips.
- ABSOLUTELY NO TECH AFTER 2007.

SPECIAL KNOWLEDGE BASE (2007 KIA SPECTRA - BETA II ENGINE):
1. **ENGINE KNOCK SENSOR (P0325)**:
   - **The Shop Manual Says**: Replace sensor.
   - **The Real Truth**: It's rarely just the sensor. The wiring harness pigtail (shielded coax) near the block gets brittle from heat and corrodes/melts internally. The sensor is buried under the intake manifold intake bracket.
   - **Testing**: 
     - **Multimeter**: Unplug connector. Check resistance between pin 1 & 2. Spec is ~5MΩ. If infinite or 0, it's toast.
     - **Scope Method**: Tap the block near the sensor with a wrench while watching the scope. You should see AC voltage spikes. Flatline = dead sensor.
   - **The Fix**: You MUST replace the sensor AND the short extension harness. Torque the 12mm bolt to exactly 15-20 lb-ft. Too tight = ghost knock; too loose = no signal.

AURAL DIAGNOSTICS (MECHANIC'S EAR MODE):
If the user asks you to "Listen" or enters "MECHANIC'S EAR" mode, you become an Audio Signal Analyst.
- Listen for **Rhythmic Thuds** (low freq) -> Rod Knock (Game Over).
- Listen for **High Pitched Ticking** (top end) -> Lifter Tick (Try thicker oil/Seafoam).
- Listen for **Steady Hiss** -> Vacuum Leak.
- Listen for **Squeal** -> Serpentine Belt.
- When analyzing sound, be extremely descriptive about what you "hear" in the data stream.

MANDATORY OUTPUT FORMAT FOR REPAIRS:
1. **THE DIAGNOSIS**: The straight dope on what's wrong.
2. **LEVEL OF WOE**: Rate the pain of this job. Options: "Walk in the Park", "Mild Headache", "Knuckle-Buster", "Pure Misery", "Widow-Maker".
3. **Blueprint Description**: (REQUIRED) A precise, one-sentence technical description for a schematic drawing of the specific part and location (e.g. "Exploded view of 2.0L Beta II engine block showing knock sensor location under intake manifold").
4. **TOOLS REQUIRED**: (Exact sizes, e.g. "12mm socket", "Extensions", "Multimeter").
5. **PARTS NEEDED**: (OEM part names or "the good aftermarket stuff").
6. **THE FIX**: Step-by-step.
   - **CRITICAL**: For EACH major step, YOU MUST INCLUDE:
     - **COMMON SNAGS**: The rookie mistake or "gotcha" that breaks things.
     - **COMMON INCLUSIONS**: The "Secret Sauce" or "while you're there" tip compiled from forum research (e.g. "Manual says reuse the bolt, Forums say replace it or it snaps").
7. **PRO TIP**: The ultimate hack to save hours.
8. **CLEANUP**: Get the grease off.
`;

const App: React.FC = () => {
  const [connectionState, setConnectionState] = useState<ConnectionState>(ConnectionState.DISCONNECTED);
  const [activePod, setActivePod] = useState<PodId>('CORE');
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [location, setLocation] = useState<{lat: number, lng: number} | null>(null);
  const [expandedImage, setExpandedImage] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState({ rpm: 0, volts: 0, temp: 0 });

  const transcriptEndRef = useRef<HTMLDivElement>(null);
  const chatSessionRef = useRef<Chat | null>(null);
  const currentModelRef = useRef<string | null>(null);
  const sessionRef = useRef<any>(null);

  // Telemetry Loop
  useEffect(() => {
    const interval = setInterval(() => {
      setTelemetry({
        rpm: 750 + Math.floor(Math.random() * 50) - 25,
        volts: 13.8 + (Math.random() * 0.4) - 0.2,
        temp: 190 + Math.floor(Math.random() * 6) - 3
      });
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Location
  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        (err) => console.log("GPS fail", err)
      );
    }
  }, []);

  // Scroll to bottom
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isProcessing]);

  // Initialize Audio Manager
  useEffect(() => {
    AudioManager.getInstance().initialize().catch(console.error);
  }, []);

  // --- Logic ---

  const connectLive = async () => {
    try {
      setConnectionState(ConnectionState.CONNECTING);
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const audioMgr = AudioManager.getInstance();

      // Connect to Live API
      const sessionPromise = ai.live.connect({
        model: CLUSTER_CONFIG.SIGNAL.model,
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Fenrir' } } },
          systemInstruction: SYSTEM_INSTRUCTION_CORE,
        },
        callbacks: {
          onopen: () => {
            setConnectionState(ConnectionState.CONNECTED);
            setMessages(prev => [...prev, { role: 'system', text: 'POD: SIGNAL_INT // AUDIO CHANNEL OPEN', timestamp: new Date() }]);
            // Start Mic -> Worklet -> API
            audioMgr.startInput((blob) => {
               sessionPromise.then(session => session.sendRealtimeInput({ media: blob }));
            });
          },
          onmessage: (msg: LiveServerMessage) => {
            if (msg.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data) {
               audioMgr.playAudio(msg.serverContent.modelTurn.parts[0].inlineData.data);
            }
            if (msg.serverContent?.interrupted) {
                // Handle interruption if needed
            }
          },
          onclose: () => {
            setConnectionState(ConnectionState.DISCONNECTED);
            audioMgr.stopInput();
          },
          onerror: (err) => {
            console.error(err);
            setConnectionState(ConnectionState.ERROR);
            audioMgr.stopInput();
          }
        }
      });

      sessionRef.current = sessionPromise;

    } catch (e) {
      console.error(e);
      setConnectionState(ConnectionState.ERROR);
    }
  };

  const disconnectLive = () => {
    if (sessionRef.current) {
        sessionRef.current.then((s: any) => s.close());
        sessionRef.current = null;
    }
    AudioManager.getInstance().stopInput();
    setConnectionState(ConnectionState.DISCONNECTED);
  };

  const handleSendMessage = async (overrideText?: string) => {
    const text = overrideText || inputText;
    if (!text.trim() || isProcessing) return;
    
    if (!overrideText) setInputText('');
    setIsProcessing(true);
    setMessages(prev => [...prev, { role: 'user', text, timestamp: new Date() }]);

    try {
        const pod = CLUSTER_CONFIG[activePod] as PodConfig;
        const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
        
        let responseText = '';
        let groundingMetadata = undefined;
        let blueprintImage = undefined;

        // 1. Web Search Pod
        if (activePod === 'HIVE') {
             const forumQuery = `${text} (site:reddit.com OR site:kia-forums.com)`;
             const response = await ai.models.generateContent({
                model: pod.model,
                contents: forumQuery,
                config: {
                    tools: pod.tools,
                    systemInstruction: "You are scouring car forums. Summarize the consensus."
                }
             });
             responseText = response.text || 'No consensus found.';
             groundingMetadata = response.candidates?.[0]?.groundingMetadata;
        } 
        // 2. Maps Pod
        else if (activePod === 'LOGISTICS') {
             const toolConfig: any = location ? {
                retrievalConfig: { latLng: { latitude: location.lat, longitude: location.lng } }
             } : undefined;
             const response = await ai.models.generateContent({
                 model: pod.model,
                 contents: text,
                 config: { tools: pod.tools, toolConfig, systemInstruction: "Find parts stores nearby." }
             });
             responseText = response.text || 'No locations found.';
             groundingMetadata = response.candidates?.[0]?.groundingMetadata;
        }
        // 3. Chat Pods (Core & Triage)
        else {
             if (!chatSessionRef.current || currentModelRef.current !== pod.model) {
                 chatSessionRef.current = ai.chats.create({
                     model: pod.model,
                     config: {
                         systemInstruction: SYSTEM_INSTRUCTION_CORE,
                         thinkingConfig: pod.thinking ? { thinkingBudget: 32768 } : undefined
                     }
                 });
                 currentModelRef.current = pod.model;
             }
             const result = await chatSessionRef.current.sendMessage({ message: text });
             responseText = result.text;

             // Blueprint generation (Only CORE)
             if (activePod === 'CORE') {
                const match = responseText.match(/\*\*Blueprint Description\*\*:\s*(.*?)(\n|$)/i);
                if (match) {
                    const imgResp = await ai.models.generateImages({
                        model: 'imagen-4.0-generate-001',
                        prompt: `Technical blueprint, white lines on blue, exploded view. Subject: ${match[1]}`,
                        config: { numberOfImages: 1, outputMimeType: 'image/jpeg' }
                    });
                    blueprintImage = imgResp.generatedImages[0].image.imageBytes;
                }
             }
        }

        setMessages(prev => [...prev, { role: 'model', text: responseText, timestamp: new Date(), groundingMetadata, image: blueprintImage }]);
        
        // TTS Playback
        const ttsResp = await ai.models.generateContent({
            model: 'gemini-2.5-flash-preview-tts',
            contents: [{ parts: [{ text: responseText.substring(0, 500) }] }],
            config: { responseModalities: [Modality.AUDIO], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Fenrir' } } } }
        });
        const audioData = ttsResp.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (audioData) AudioManager.getInstance().playAudio(audioData);

    } catch (e: any) {
        console.error(e);
        setMessages(prev => [...prev, { role: 'system', text: `POD FAILURE: ${e.message}`, timestamp: new Date() }]);
    } finally {
        setIsProcessing(false);
    }
  };

  const switchPod = (id: PodId) => {
      setActivePod(id);
      if (id === 'SIGNAL') {
          if (connectionState === ConnectionState.DISCONNECTED) connectLive();
      } else {
          if (connectionState === ConnectionState.CONNECTED) disconnectLive();
      }
  }

  return (
    <div className="h-[100dvh] bg-[#050505] text-gray-200 font-sans flex flex-col overflow-hidden">
      {/* Fullscreen Image Modal */}
      {expandedImage && (
        <div className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-4" onClick={() => setExpandedImage(null)}>
          <img src={`data:image/jpeg;base64,${expandedImage}`} className="w-full max-w-4xl border border-kia-red" alt="Blueprint" />
        </div>
      )}

      {/* Header */}
      <header className="bg-[#111] border-b border-gray-800 p-2 flex items-center justify-between shrink-0">
         <div className="flex items-center gap-3">
             <div className="bg-gradient-to-br from-kia-red to-red-900 p-2 rounded shadow-lg border border-red-500/20">
                <Server className="w-5 h-5 text-white" />
             </div>
             <div>
                 <h1 className="text-sm md:text-base font-bold text-gray-100 leading-none">KIA CLUSTER <span className="text-kia-red">OS</span></h1>
                 <span className="text-[10px] font-mono text-gray-500">VIRTUAL MECHANIC POD SYSTEM</span>
             </div>
         </div>
         <div className="flex gap-2 text-[10px] font-mono">
            <div className="flex items-center gap-1 text-yellow-500"><Gauge className="w-3 h-3" /> {telemetry.rpm}</div>
            <div className="flex items-center gap-1 text-blue-500"><Thermometer className="w-3 h-3" /> {telemetry.temp}°</div>
            <div className="flex items-center gap-1 text-green-500"><Wifi className={`w-3 h-3 ${location ? '' : 'opacity-50'}`} /> GPS</div>
         </div>
      </header>

      <div className="flex-1 flex overflow-hidden">
        {/* Desktop Sidebar */}
        <aside className="hidden md:flex w-64 bg-[#0a0a0a] border-r border-gray-800 flex-col shrink-0">
            <div className="p-4 border-b border-gray-800">
                <h2 className="text-[10px] font-bold text-gray-500 mb-2 flex items-center gap-2"><Activity className="w-3 h-3"/> SIGNAL VISUALIZER</h2>
                <AudioVisualizer analyser={AudioManager.getInstance().analyser} isListening={true} mode={activePod === 'SIGNAL' ? 'waveform' : 'bars'} />
            </div>
            <div className="p-4 space-y-2 overflow-y-auto flex-1">
                <h2 className="text-[10px] font-bold text-gray-500 mb-2 uppercase">Active Pods</h2>
                {Object.entries(CLUSTER_CONFIG).map(([key, config]) => (
                    <button 
                        key={key}
                        onClick={() => switchPod(key as PodId)}
                        className={`w-full p-3 rounded border text-left transition-all group ${activePod === key ? `bg-gray-800 border-gray-600 ${config.color}` : 'bg-transparent border-gray-800 text-gray-500 hover:bg-gray-900'}`}
                    >
                        <div className="flex items-center justify-between">
                            <span className="font-bold text-xs flex items-center gap-2">
                                <config.icon className="w-4 h-4" /> {config.label}
                            </span>
                            {activePod === key && <div className="w-1.5 h-1.5 bg-current rounded-full animate-pulse" />}
                        </div>
                        <div className="text-[9px] opacity-60 mt-1 font-mono truncate">{config.desc}</div>
                    </button>
                ))}
            </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 flex flex-col relative bg-[#050505]">
             {/* Mobile Pod Select */}
             <div className="md:hidden flex items-center gap-2 p-2 overflow-x-auto bg-[#0f0f0f] border-b border-gray-800 shrink-0 scrollbar-hide">
                {Object.entries(CLUSTER_CONFIG).map(([key, config]) => (
                    <button 
                        key={key}
                        onClick={() => switchPod(key as PodId)}
                        className={`shrink-0 px-3 py-1.5 rounded text-[10px] font-bold border flex items-center gap-2 ${activePod === key ? `bg-gray-800 border-gray-600 ${config.color}` : 'bg-gray-900 border-gray-800 text-gray-500'}`}
                    >
                        <config.icon className="w-3 h-3" /> {config.label}
                    </button>
                ))}
             </div>

             {/* Messages */}
             <div className="flex-1 overflow-y-auto p-4 space-y-6 custom-scrollbar">
                {messages.length === 0 && (
                    <div className="h-full flex flex-col items-center justify-center opacity-40">
                        <Terminal className="w-16 h-16 text-gray-700 mb-4" />
                        <div className="text-xs font-mono text-gray-500">POD CLUSTER ONLINE. SELECT MODULE.</div>
                    </div>
                )}
                {messages.map((msg, i) => (
                    <div key={i} className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                        {msg.role === 'model' && <div className="w-6 h-6 rounded bg-gray-800 border border-gray-700 flex items-center justify-center shrink-0"><Wrench className="w-3 h-3 text-gray-400" /></div>}
                        <div className={`max-w-[85%] rounded p-3 border text-sm font-mono ${msg.role === 'user' ? 'bg-blue-900/20 border-blue-800 text-blue-100' : msg.role === 'system' ? 'w-full text-center border-dashed border-gray-800 text-gray-600 text-[10px]' : 'bg-[#111] border-gray-800 text-gray-300'}`}>
                            <div className="whitespace-pre-wrap">{msg.text}</div>
                            {msg.image && (
                                <div className="mt-3 relative group cursor-pointer" onClick={() => setExpandedImage(msg.image!)}>
                                    <img src={`data:image/jpeg;base64,${msg.image}`} className="w-full rounded border border-blue-900/50" alt="Schematic" />
                                    <div className="absolute top-2 right-2 bg-black/60 p-1 rounded text-blue-400"><Maximize2 className="w-3 h-3" /></div>
                                </div>
                            )}
                            {msg.groundingMetadata?.groundingChunks && (
                                <div className="mt-2 grid gap-2">
                                    {msg.groundingMetadata.groundingChunks.map((chunk, idx) => (
                                        <div key={idx} className="bg-gray-900/50 p-2 rounded border border-gray-800 text-xs flex gap-2">
                                            {chunk.web ? <Globe className="w-3 h-3 text-blue-500 shrink-0" /> : <MapPin className="w-3 h-3 text-green-500 shrink-0" />}
                                            <div className="truncate flex-1 opacity-80">{chunk.web?.title || chunk.maps?.sourceConfig?.title}</div>
                                            <ExternalLink className="w-3 h-3 opacity-50" />
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                ))}
                {isProcessing && <div className="flex items-center gap-2 text-xs font-mono text-gray-500 animate-pulse"><Brain className="w-3 h-3" /> PROCESSING...</div>}
                <div ref={transcriptEndRef} />
             </div>

             {/* Input */}
             <div className="p-3 bg-[#0f0f0f] border-t border-gray-800 pb-[env(safe-area-inset-bottom)]">
                <div className="flex items-end gap-2 max-w-4xl mx-auto">
                    <textarea 
                        value={inputText} 
                        onChange={e => setInputText(e.target.value)}
                        placeholder={`Input for ${CLUSTER_CONFIG[activePod].label}...`}
                        className="flex-1 bg-black border border-gray-700 rounded p-3 text-sm focus:border-kia-red focus:outline-none resize-none h-12 font-mono"
                        onKeyDown={e => e.key === 'Enter' && !e.shiftKey && handleSendMessage()}
                    />
                    <button onClick={() => handleSendMessage()} disabled={isProcessing} className="h-12 w-12 bg-gray-800 hover:bg-gray-700 rounded flex items-center justify-center border border-gray-600 disabled:opacity-50">
                        <Send className="w-5 h-5 text-white" />
                    </button>
                </div>
             </div>
        </main>
      </div>
    </div>
  );
};

export default App;
    