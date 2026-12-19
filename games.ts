// Add a new game here and it shows up on the hub automatically.
export interface GameDef {
  id: 'chess' | 'ludo';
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
];
