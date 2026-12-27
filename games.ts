// Add a new game here and it shows up on the hub automatically.
export interface GameDef {
  id: 'chess' | 'ludo' | 'carrom' | 'draw' | 'stack' | 'jigsaw' | 'prism';
  title: string;
  tagline: string;
  icon: string;
  from: string; // gradient colours
  to: string;
  chips: string[];
}

export const GAMES: GameDef[] = [
  { id: 'chess', title: 'Chess 3D', tagline: 'Classic strategy in full 3D. Outsmart the computer or a friend.', icon: '♞',
    from: '#2b1a0a', to: '#ff7a1a', chips: ['🤖 Computer', '👥 Friend (room code)'] },
  { id: 'ludo', title: 'Ludo 3D', tagline: 'Roll the dice and race home. Play with up to 3 friends.', icon: '🎲',
    from: '#1a1030', to: '#e53935', chips: ['🤖 Computer', '👥 2–4 players'] },
  { id: 'carrom', title: 'Carrom 3D', tagline: 'Flick the striker, pocket your coins, cover the Queen.', icon: '🎯',
    from: '#2a1808', to: '#d99a2b', chips: ['🤖 Computer', '👥 Friend (room code)'] },
  { id: 'draw', title: 'Draw & Guess', tagline: 'One draws, everyone guesses the word. Fast, funny, 2–8 players.', icon: '🎨',
    from: '#2a1040', to: '#ec407a', chips: ['👥 2–8 players', '😂 Emoji'] },
  { id: 'stack', title: 'Stack Ball', tagline: 'Smash through the helix tower. Dodge the dark wedges, chain combos, collect gems.', icon: '🔴',
    from: '#0f1f4a', to: '#ff4d8d', chips: ['🎮 Solo', '💎 Gems & skins'] },
  { id: 'jigsaw', title: '3D Jigsaw Master', tagline: 'Real 3D puzzle pieces, endless levels, coins, hints and beautiful tables.', icon: '🧩',
    from: '#2a1408', to: '#f2a93b', chips: ['🎮 Solo', '🪙 Coins & rewards'] },
  { id: 'prism', title: 'Prism Cascade 3D', tagline: 'Match glowing gems in 3D. Unlimited levels, special gems, frost, crates and daily rewards.', icon: '💎',
    from: '#1b0f3d', to: '#ff6ad5', chips: ['🎮 Solo', '♾ Unlimited levels'] },
];
