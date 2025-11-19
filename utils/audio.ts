
import { Blob } from '@google/genai';

// Embedded AudioWorkletProcessor to avoid loading external files
const WORKLET_CODE = `
class PCMProcessor extends AudioWorkletProcessor {
  process(inputs, outputs, parameters) {
    const input = inputs[0];
    if (input && input.length > 0) {
      const channelData = input[0];
      this.port.postMessage(channelData);
    }
    return true;
  }
}
registerProcessor('pcm-processor', PCMProcessor);
`;

export class AudioManager {
  private static instance: AudioManager;
  public audioContext: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private mediaStream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  public analyser: AnalyserNode | null = null;
  private isInitialized = false;
  private workletUrl: string | null = null;

  private constructor() {}

  static getInstance(): AudioManager {
    if (!AudioManager.instance) {
      AudioManager.instance = new AudioManager();
    }
    return AudioManager.instance;
  }

  async initialize() {
    if (this.isInitialized) {
        if (this.audioContext?.state === 'suspended') {
            await this.audioContext.resume();
        }
        return;
    }

    // We use 24kHz to match Gemini's high-quality TTS output natively
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    this.audioContext = new AudioContextClass({ sampleRate: 24000 });

    this.analyser = this.audioContext.createAnalyser();
    this.analyser.fftSize = 2048; // High res for waveform
    this.analyser.smoothingTimeConstant = 0.5;

    // Load Worklet from Blob
    const blob = new Blob([WORKLET_CODE], { type: 'application/javascript' });
    this.workletUrl = URL.createObjectURL(blob);
    
    try {
        await this.audioContext.audioWorklet.addModule(this.workletUrl);
        this.isInitialized = true;
    } catch (e) {
        console.error("Failed to load AudioWorklet", e);
        throw e;
    }
  }

  async startInput(onAudioData: (data: Blob) => void) {
    await this.initialize();
    if (!this.audioContext) return;

    try {
        this.mediaStream = await navigator.mediaDevices.getUserMedia({ 
            audio: {
                channelCount: 1,
                echoCancellation: true,
                autoGainControl: true,
                noiseSuppression: true,
                sampleRate: 24000 // Try to match context
            } 
        });

        this.sourceNode = this.audioContext.createMediaStreamSource(this.mediaStream);
        this.workletNode = new AudioWorkletNode(this.audioContext, 'pcm-processor');

        this.workletNode.port.onmessage = (event) => {
            const inputData = event.data as Float32Array;
            if (inputData) {
                const pcmBlob = this.createPcmBlob(inputData);
                onAudioData(pcmBlob);
            }
        };

        this.sourceNode.connect(this.workletNode);
        this.workletNode.connect(this.audioContext.destination); // Keep alive
        
        // Connect to analyser for visualization of Mic input
        this.sourceNode.connect(this.analyser!);

    } catch (e) {
        console.error("Error starting input", e);
        throw e;
    }
  }

  async playAudio(base64Audio: string): Promise<AudioBufferSourceNode | null> {
    await this.initialize();
    if (!this.audioContext) return null;

    try {
        const audioData = this.base64ToUint8Array(base64Audio);
        const buffer = await this.audioContext.decodeAudioData(audioData.buffer);
        
        const source = this.audioContext.createBufferSource();
        source.buffer = buffer;
        
        // Connect to analyser for visualization of playback
        source.connect(this.analyser!);
        this.analyser!.connect(this.audioContext.destination);
        
        source.start();
        return source;
    } catch (e) {
        console.error("Error playing audio", e);
        return null;
    }
  }

  stopInput() {
    if (this.mediaStream) {
        this.mediaStream.getTracks().forEach(track => track.stop());
        this.mediaStream = null;
    }
    if (this.sourceNode) {
        this.sourceNode.disconnect();
        this.sourceNode = null;
    }
    if (this.workletNode) {
        this.workletNode.disconnect();
        this.workletNode = null;
    }
  }

  // --- Utils ---

  private createPcmBlob(data: Float32Array): Blob {
    const l = data.length;
    const int16 = new Int16Array(l);
    for (let i = 0; i < l; i++) {
      // Clamp to [-1, 1]
      const s = Math.max(-1, Math.min(1, data[i]));
      int16[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
    }
    
    // Convert to base64
    let binary = '';
    const bytes = new Uint8Array(int16.buffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    
    return {
      data: btoa(binary),
      mimeType: 'audio/pcm;rate=24000', // We are sending 24k
    };
  }

  private base64ToUint8Array(base64: string): Uint8Array {
    const binaryString = atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
  }
}
