import { useWallet } from '@solana/wallet-adapter-react';

export const PauseButton = ({ isPaused, onToggle }: { isPaused: boolean, onToggle: any }) => {
    return (
        <button 
            onClick={onToggle}
            className={`px-6 py-3 rounded-lg font-bold text-white transition ${
                isPaused ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700 shadow-lg shadow-red-900/20'
            }`}
        >
            {isPaused ? "▶ RESUME AGENT" : "⏸ EMERGENCY PAUSE"}
        </button>
    );
};