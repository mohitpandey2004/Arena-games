// Add a new game here and it shows up on the hub automatically.
export interface GameDef {
  id: 'chess' | 'ludo' | 'carrom' | 'draw' | 'stackball';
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
  { id: 'stackball', title: 'Stack Ball 3D', tagline: 'Smash through rotating 3D helix platforms and avoid the dark traps!', icon: '🔥',
    from: '#1a0b2e', to: '#ff512f', chips: ['⚡ Arcade 3D', '🏆 Endless Levels'] },
];
