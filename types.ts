
export interface Message {
    role: 'user' | 'model' | 'system';
    text: string;
    timestamp: Date;
    image?: string; // Base64 string for blueprints
    groundingMetadata?: {
        groundingChunks?: Array<{
            web?: { uri: string; title: string };
            maps?: { 
                sourceConfig: { title: string; thumbnail: { imageUri: string } };
                placeAnswerSources?: { reviewSnippets?: { content: string }[] };
            };
        }>;
    };
}

export enum ConnectionState {
    DISCONNECTED = 'DISCONNECTED',
    CONNECTING = 'CONNECTING',
    CONNECTED = 'CONNECTED',
    ERROR = 'ERROR'
}

export interface AudioVisualizerProps {
    analyser: AnalyserNode | null;
    isListening: boolean;
}
