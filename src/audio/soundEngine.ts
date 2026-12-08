import type { SoundEventKind } from '../../shared/moveTree';

class TacticalSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  setMuted(next: boolean): void {
    this.muted = next;
  }

  isMuted(): boolean {
    return this.muted;
  }

  play(kind: SoundEventKind): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    switch (kind) {
      case 'move':
        this.tone(ctx, now, { freqStart: 340, freqEnd: 210, duration: 0.045, gain: 0.07, type: 'triangle' });
        break;
      case 'capture':
        this.tone(ctx, now, { freqStart: 560, freqEnd: 150, duration: 0.065, gain: 0.1, type: 'sawtooth', filterHz: 1400 });
        this.tone(ctx, now + 0.015, { freqStart: 220, freqEnd: 110, duration: 0.05, gain: 0.07, type: 'sine' });
        break;
      case 'check':
        this.tone(ctx, now, { freqStart: 780, freqEnd: 740, duration: 0.085, gain: 0.09, type: 'sine' });
        this.tone(ctx, now + 0.045, { freqStart: 1170, freqEnd: 1100, duration: 0.095, gain: 0.07, type: 'triangle' });
        break;
      case 'castle':
        this.tone(ctx, now, { freqStart: 280, freqEnd: 320, duration: 0.045, gain: 0.075, type: 'triangle' });
        this.tone(ctx, now + 0.055, { freqStart: 380, freqEnd: 420, duration: 0.05, gain: 0.08, type: 'triangle' });
        break;
      case 'promote':
        this.tone(ctx, now, { freqStart: 440, freqEnd: 460, duration: 0.05, gain: 0.07, type: 'sine' });
        this.tone(ctx, now + 0.045, { freqStart: 660, freqEnd: 680, duration: 0.055, gain: 0.075, type: 'sine' });
        this.tone(ctx, now + 0.095, { freqStart: 880, freqEnd: 920, duration: 0.085, gain: 0.08, type: 'triangle' });
        break;
      case 'end':
        this.tone(ctx, now, { freqStart: 523.25, freqEnd: 515, duration: 0.14, gain: 0.085, type: 'sine' });
        this.tone(ctx, now + 0.09, { freqStart: 392, freqEnd: 261.63, duration: 0.22, gain: 0.08, type: 'triangle' });
        break;
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    return this.ctx;
  }

  private tone(
    ctx: AudioContext,
    startTime: number,
    opts: {
      freqStart: number;
      freqEnd: number;
      duration: number;
      gain: number;
      type: OscillatorType;
      filterHz?: number;
    }
  ): void {
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();
    osc.type = opts.type;
    osc.frequency.setValueAtTime(opts.freqStart, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqEnd), startTime + opts.duration);

    gainNode.gain.setValueAtTime(0.0001, startTime);
    gainNode.gain.linearRampToValueAtTime(opts.gain, startTime + 0.006);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + opts.duration);

    if (opts.filterHz) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(opts.filterHz, startTime);
      osc.connect(filter);
      filter.connect(gainNode);
    } else {
      osc.connect(gainNode);
    }

    gainNode.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + opts.duration + 0.01);
  }
}

export const soundEngine = new TacticalSoundEngine();
