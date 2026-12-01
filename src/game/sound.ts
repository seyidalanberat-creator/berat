class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    volume = 0.12,
    endFreq?: number
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration);
  }

  public playPaddleHit() {
    this.playTone(320, 0.08, 'triangle', 0.14, 480);
  }

  public playWallHit() {
    this.playTone(210, 0.05, 'sine', 0.08, 170);
  }

  public playBrickBreak(comboCount = 1) {
    const base = Math.min(960, 440 + comboCount * 28);
    this.playTone(base, 0.11, 'square', 0.075, base * 1.35);
  }

  public playSteelClink() {
    this.playTone(780, 0.09, 'triangle', 0.1, 520);
  }

  public playPowerUp() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      setTimeout(() => {
        this.playTone(freq, 0.09, 'triangle', 0.1);
      }, idx * 45);
    });
  }

  public playLifeLost() {
    this.playTone(340, 0.32, 'sawtooth', 0.1, 110);
  }

  public playLevelWon() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((freq, idx) => {
      setTimeout(() => {
        this.playTone(freq, 0.16, 'triangle', 0.12);
      }, idx * 75);
    });
  }

  public playGameOver() {
    const notes = [392, 349.23, 311.13, 261.63];
    notes.forEach((freq, idx) => {
      setTimeout(() => {
        this.playTone(freq, 0.22, 'sawtooth', 0.09);
      }, idx * 120);
    });
  }

  public playAlienSpawn() {
    this.playTone(440, 0.14, 'sine', 0.08, 880);
    setTimeout(() => {
      this.playTone(660, 0.16, 'sine', 0.08, 1020);
    }, 90);
  }

  public playAlienHitPower() {
    const notes = [587.33, 783.99, 987.77, 1174.66, 1567.98];
    notes.forEach((freq, idx) => {
      setTimeout(() => {
        this.playTone(freq, 0.12, 'triangle', 0.13);
      }, idx * 50);
    });
  }

  public playLaserShoot() {
    this.playTone(920, 0.07, 'sawtooth', 0.055, 280);
  }

  public playShieldBounce() {
    this.playTone(260, 0.11, 'sine', 0.12, 520);
  }
}

export const soundEngine = new SoundEngine();
