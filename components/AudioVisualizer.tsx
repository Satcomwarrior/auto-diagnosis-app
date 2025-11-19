
import React, { useEffect, useRef, useState } from 'react';
import { AudioVisualizerProps } from '../types';

type VisualizerMode = 'bars' | 'waveform' | 'mirror';

const AudioVisualizer: React.FC<AudioVisualizerProps & { mode?: VisualizerMode; theme?: string }> = ({ 
  analyser, 
  isListening, 
  theme = 'kia-tech',
  mode = 'bars' 
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const animationRef = useRef<number | null>(null);
  const [dimensions, setDimensions] = useState({ width: 600, height: 128 });

  useEffect(() => {
    const resizeObserver = new ResizeObserver((entries) => {
      if (entries[0]) {
        const { width, height } = entries[0].contentRect;
        setDimensions({ width: Math.floor(width), height: Math.floor(height) });
      }
    });

    if (containerRef.current) resizeObserver.observe(containerRef.current);
    return () => resizeObserver.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !analyser) return;

    canvas.width = dimensions.width * window.devicePixelRatio;
    canvas.height = dimensions.height * window.devicePixelRatio;
    canvas.style.width = dimensions.width + 'px';
    canvas.style.height = dimensions.height + 'px';

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(window.devicePixelRatio, window.devicePixelRatio);

    const bufferLength = analyser.frequencyBinCount;
    const freqData = new Uint8Array(bufferLength);
    const timeData = new Uint8Array(bufferLength);
    let prevFreq = new Uint8Array(bufferLength);

    const draw = () => {
      animationRef.current = requestAnimationFrame(draw);
      ctx.clearRect(0, 0, dimensions.width, dimensions.height);

      // Background
      ctx.fillStyle = '#0f0f0f';
      ctx.fillRect(0, 0, dimensions.width, dimensions.height);

      // Grid
      ctx.strokeStyle = '#222';
      ctx.lineWidth = 1;
      for (let i = 1; i < 5; i++) {
        const y = (dimensions.height / 5) * i;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(dimensions.width, y);
        ctx.stroke();
      }

      if (!isListening) {
        ctx.strokeStyle = '#444';
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.moveTo(0, dimensions.height / 2);
        ctx.lineTo(dimensions.width, dimensions.height / 2);
        ctx.stroke();
        ctx.setLineDash([]);
        return;
      }

      analyser.getByteFrequencyData(freqData);
      analyser.getByteTimeDomainData(timeData);

      // Smoothing
      for (let i = 0; i < bufferLength; i++) {
        freqData[i] = Math.max(freqData[i], prevFreq[i] * 0.85);
      }
      prevFreq.set(freqData);

      if (mode === 'bars' || mode === 'mirror') {
        const barWidth = (dimensions.width / bufferLength) * 2.5;
        let x = 0;

        for (let i = 0; i < bufferLength; i++) {
          let barHeight = (freqData[i] / 255) * dimensions.height * 1.25;
          const gradient = ctx.createLinearGradient(0, dimensions.height, 0, dimensions.height - barHeight);
          gradient.addColorStop(0, '#ff3333');
          gradient.addColorStop(1, '#440000');
          ctx.fillStyle = gradient;
          ctx.fillRect(x, dimensions.height - barHeight, barWidth, barHeight);
          x += barWidth + 1;
        }
      }

      if (mode === 'waveform' || mode === 'mirror') {
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ff4444';
        ctx.beginPath();
        const sliceWidth = dimensions.width / bufferLength;
        let x = 0;

        for (let i = 0; i < bufferLength; i++) {
          const v = timeData[i] / 128.0;
          const y = v * dimensions.height / 2;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
          x += sliceWidth;
        }
        ctx.lineTo(dimensions.width, dimensions.height / 2);
        ctx.stroke();
      }
    };

    draw();
    return () => { if (animationRef.current) cancelAnimationFrame(animationRef.current); };
  }, [analyser, isListening, dimensions, mode, theme]);

  return (
    <div ref={containerRef} className="w-full h-32 bg-black border border-gray-800 rounded overflow-hidden relative">
      <canvas ref={canvasRef} className="w-full h-full" />
      <div className="absolute top-1 right-2 text-[9px] font-bold text-red-600 bg-black/70 px-2 py-1 rounded">
        {isListening ? 'SIGNAL ACTIVE' : 'NO SIGNAL'} • {mode.toUpperCase()}
      </div>
    </div>
  );
};

export default AudioVisualizer;
    