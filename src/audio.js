let audioCtx = null;

export function playModeTransitionSound(isRecall) {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const now = audioCtx.currentTime;

    function playNote(frequency, startTime, duration) {
        const osc = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        
        osc.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        
        osc.type = 'sine';
        osc.frequency.setValueAtTime(frequency, startTime);
        
        gainNode.gain.setValueAtTime(0, startTime);
        gainNode.gain.linearRampToValueAtTime(0.2, startTime + 0.05);
        gainNode.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
        
        osc.start(startTime);
        osc.stop(startTime + duration);
    }

    if (isRecall) {
        playNote(659.25, now, 0.4);       
        playNote(523.25, now + 0.15, 0.4); 
        playNote(440.00, now + 0.3, 0.6);  
    } else {
        playNote(261.63, now, 0.3);       
        playNote(329.63, now + 0.15, 0.3); 
        playNote(392.00, now + 0.3, 0.3);  
        playNote(523.25, now + 0.45, 0.6); 
    }
}