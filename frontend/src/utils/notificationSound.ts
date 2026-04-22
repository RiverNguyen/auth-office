const STORAGE_KEY = 'eoffice:notifSoundMuted';

export function isNotificationSoundMuted(): boolean {
    try {
        return localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
        return false;
    }
}

export function setNotificationSoundMuted(muted: boolean): void {
    try {
        if (muted) localStorage.setItem(STORAGE_KEY, '1');
        else localStorage.removeItem(STORAGE_KEY);
    } catch {
        /* ignore */
    }
}

/** Tiếng thông báo giống Messenger - Pop ngắn & vui vẻ (Web Audio API). */
export function playNotificationSound(): void {
    if (typeof window === 'undefined' || isNotificationSoundMuted()) return;
    try {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        const ctx = new AC();
        const gain = ctx.createGain();
        gain.connect(ctx.destination);

        // Main tone: Cao, ngắn, "Pop" sound (Messenger style)
        const mainOsc = ctx.createOscillator();
        mainOsc.type = 'sine';
        mainOsc.frequency.setValueAtTime(850, ctx.currentTime);
        mainOsc.frequency.exponentialRampToValueAtTime(650, ctx.currentTime + 0.15);
        mainOsc.connect(gain);

        // Second tone: Lower, creates warmth & vibrancy
        const secondOsc = ctx.createOscillator();
        secondOsc.type = 'sine';
        secondOsc.frequency.setValueAtTime(620, ctx.currentTime + 0.05);
        secondOsc.frequency.exponentialRampToValueAtTime(480, ctx.currentTime + 0.18);
        secondOsc.connect(gain);

        // Volume envelope: Quick attack, moderate sustain, fast release
        gain.gain.setValueAtTime(0.0001, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.35, ctx.currentTime + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + 0.1);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.2);

        mainOsc.start(ctx.currentTime);
        mainOsc.stop(ctx.currentTime + 0.15);
        secondOsc.start(ctx.currentTime + 0.05);
        secondOsc.stop(ctx.currentTime + 0.2);

        secondOsc.onended = () => {
            try {
                void ctx.close();
            } catch {
                /* ignore */
            }
        };
    } catch {
        /* autoplay policy / không hỗ trợ */
    }
}
