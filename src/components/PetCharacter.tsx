import React from 'react';
import type { PetCharacterId } from '../types';

export type PetMood =
  | 'idle'
  | 'happy'
  | 'chill'
  | 'judging'
  | 'panic'
  | 'walk'
  | 'climb'
  | 'hop'
  | 'petted'
  | 'dragged';

export interface PetMeta {
  id: PetCharacterId;
  name: string;
  tagline: string;
}

export const PET_CHARACTERS: PetMeta[] = [
  { id: 'orange-cat', name: 'Kucing Oren', tagline: 'Si barbar penuh semangat' },
  { id: 'black-cat', name: 'Kucing Hitam', tagline: 'Void elegan mata emas' },
  { id: 'white-cat', name: 'Kucing Putih', tagline: 'Kalem & rapi banget' },
  { id: 'spotted-cat', name: 'Kucing Tutul', tagline: 'Belang tutul lincah' },
  { id: 'capybara', name: 'Capybara', tagline: 'Paling santai sedunia' },
];

interface PetCharacterProps {
  character: PetCharacterId;
  mood?: PetMood;
  facingLeft?: boolean;
  tiltDeg?: number;
  size?: number;
}

interface CatPalette {
  body: string;
  bodyShade: string;
  belly: string;
  outline: string;
  earInner: string;
  eye: string;
  nose: string;
  cheek: string;
  stripes?: string;
  spotsA?: string;
  spotsB?: string;
}

const CAT_PALETTES: Record<Exclude<PetCharacterId, 'capybara'>, CatPalette> = {
  'orange-cat': {
    body: '#fb923c',
    bodyShade: '#ea580c',
    belly: '#ffedd5',
    outline: '#9a3412',
    earInner: '#fda4af',
    eye: '#1c1917',
    nose: '#f43f5e',
    cheek: 'rgba(244, 63, 94, 0.34)',
    stripes: '#c2410c',
  },
  'black-cat': {
    body: '#1e293b',
    bodyShade: '#0f172a',
    belly: '#334155',
    outline: '#64748b',
    earInner: '#475569',
    eye: '#facc15',
    nose: '#f472b6',
    cheek: 'rgba(244, 114, 182, 0.28)',
  },
  'white-cat': {
    body: '#f8fafc',
    bodyShade: '#e2e8f0',
    belly: '#ffffff',
    outline: '#94a3b8',
    earInner: '#fbcfe8',
    eye: '#0ea5e9',
    nose: '#fb7185',
    cheek: 'rgba(251, 113, 133, 0.32)',
  },
  'spotted-cat': {
    body: '#fef3c7',
    bodyShade: '#fde68a',
    belly: '#fffbeb',
    outline: '#78350f',
    earInner: '#fda4af',
    eye: '#15803d',
    nose: '#f43f5e',
    cheek: 'rgba(244, 63, 94, 0.28)',
    spotsA: '#ea580c',
    spotsB: '#451a03',
  },
};

export const PetCharacter: React.FC<PetCharacterProps> = ({
  character,
  mood = 'idle',
  facingLeft = false,
  tiltDeg = 0,
  size = 104,
}) => {
  const animClass = `pet-svg pet-mood-${mood}`;
  const clampedTilt = Math.max(-32, Math.min(32, tiltDeg));
  const flipStyle: React.CSSProperties = {
    transform: `${facingLeft ? 'scaleX(-1)' : 'scaleX(1)'} rotate(${clampedTilt}deg)`,
    transition: 'transform 0.22s ease',
    width: size,
    height: size,
    display: 'block',
  };

  if (character === 'capybara') {
    return (
      <div className={animClass} style={{ width: size, height: size, position: 'relative' }}>
        <svg viewBox="0 0 120 120" style={flipStyle} aria-label="Capybara">
          {/* Shadow */}
          <ellipse cx="60" cy="108" rx="34" ry="6" fill="rgba(0,0,0,0.22)" />

          {/* Back legs */}
          <rect x="28" y="88" width="14" height="17" rx="7" fill="#6b4423" stroke="#452a14" strokeWidth="2.2" />
          <rect x="76" y="88" width="14" height="17" rx="7" fill="#6b4423" stroke="#452a14" strokeWidth="2.2" />

          {/* Chunky Body */}
          <ellipse cx="56" cy="76" rx="35" ry="26" fill="#9c6b43" stroke="#4a2e16" strokeWidth="2.6" />
          {/* Soft Belly Highlight */}
          <ellipse cx="56" cy="84" rx="24" ry="14" fill="#b88459" opacity="0.65" />

          {/* Front paws */}
          <rect className="pet-paw-l" x="42" y="90" width="13" height="16" rx="6.5" fill="#7c502c" stroke="#452a14" strokeWidth="2.2" />
          <rect className="pet-paw-r" x="64" y="90" width="13" height="16" rx="6.5" fill="#7c502c" stroke="#452a14" strokeWidth="2.2" />

          {/* Head */}
          <g className="pet-head">
            {/* Tiny round ears */}
            <circle cx="44" cy="36" r="8" fill="#7c502c" stroke="#4a2e16" strokeWidth="2.4" />
            <circle cx="44" cy="36" r="4" fill="#5c391d" />
            <circle cx="78" cy="36" r="8" fill="#7c502c" stroke="#4a2e16" strokeWidth="2.4" />
            <circle cx="78" cy="36" r="4" fill="#5c391d" />

            {/* Iconic blocky capybara head */}
            <rect x="33" y="34" width="58" height="42" rx="20" fill="#a67449" stroke="#4a2e16" strokeWidth="2.6" />
            {/* Signature darker rectangular snout */}
            <rect x="61" y="47" width="32" height="26" rx="11" fill="#7c502c" stroke="#4a2e16" strokeWidth="2.2" />
            {/* Nostrils */}
            <circle cx="79" cy="55" r="2.2" fill="#2c180a" />
            <circle cx="87" cy="55" r="2.2" fill="#2c180a" />
            {/* Mouth */}
            {mood === 'happy' || mood === 'petted' || mood === 'hop' ? (
              <path d="M 74 64 Q 80 70 86 64" fill="none" stroke="#2c180a" strokeWidth="2.2" strokeLinecap="round" />
            ) : mood === 'panic' || mood === 'dragged' ? (
              <ellipse cx="81" cy="65" rx="5.2" ry="4.6" fill="#e11d48" stroke="#2c180a" strokeWidth="1.8" />
            ) : (
              <path d="M 75 65 Q 81 67 86 64" fill="none" stroke="#2c180a" strokeWidth="2" strokeLinecap="round" />
            )}

            {/* Cheeks */}
            <ellipse cx="52" cy="62" rx="5.5" ry="3.2" fill="rgba(244, 63, 94, 0.34)" />

            {/* Capybara Eyes */}
            {mood === 'happy' || mood === 'petted' || mood === 'hop' ? (
              <path d="M 47 52 Q 52 46 57 52" fill="none" stroke="#2c180a" strokeWidth="2.8" strokeLinecap="round" />
            ) : mood === 'chill' ? (
              <path d="M 47 52 L 57 52" stroke="#2c180a" strokeWidth="2.6" strokeLinecap="round" />
            ) : mood === 'climb' ? (
              <>
                <ellipse cx="52" cy="51" rx="3.6" ry="4.2" fill="#2c180a" />
                <circle cx="53" cy="49.5" r="1.4" fill="#ffffff" />
                <line x1="46" y1="45" x2="57" y2="47" stroke="#4a2e16" strokeWidth="2.2" strokeLinecap="round" />
              </>
            ) : mood === 'judging' ? (
              <>
                <circle cx="52" cy="53" r="3.6" fill="#2c180a" />
                <line x1="46" y1="49" x2="58" y2="51" stroke="#4a2e16" strokeWidth="2.6" strokeLinecap="round" />
              </>
            ) : mood === 'panic' || mood === 'dragged' ? (
              <>
                <circle cx="52" cy="52" r="6.2" fill="#ffffff" stroke="#2c180a" strokeWidth="2" />
                <circle cx="53.5" cy="52" r="2.1" fill="#2c180a" />
                {mood === 'dragged' && (
                  <path d="M 45 43 L 58 46" stroke="#2c180a" strokeWidth="2.2" strokeLinecap="round" />
                )}
              </>
            ) : (
              <g className="pet-eyes-blink">
                <ellipse cx="52" cy="52" rx="3.4" ry="3.8" fill="#2c180a" />
                <circle cx="53.2" cy="50.7" r="1.2" fill="#ffffff" />
              </g>
            )}

            {/* Signature Mandarin Orange perched on Capybara's head! */}
            <g className="pet-orange">
              <circle cx="60" cy="24" r="10.5" fill="#f97316" stroke="#c2410c" strokeWidth="2" />
              <circle cx="57" cy="21" r="2.6" fill="#fdba74" opacity="0.7" />
              <path d="M 60 13 Q 66 8 70 13 Q 65 17 60 14" fill="#22c55e" stroke="#15803d" strokeWidth="1.4" />
            </g>
          </g>

          {/* Mood Overlays */}
          {(mood === 'panic' || mood === 'dragged') && (
            <path d="M 94 34 Q 98 42 94 46 Q 90 42 94 34 Z" fill="#38bdf8" stroke="#0284c7" strokeWidth="1.2" />
          )}
        </svg>
        <MoodParticles mood={mood} />
      </div>
    );
  }

  // Render one of the 4 Cat variants
  const p = CAT_PALETTES[character];
  const isDarkEye = character === 'orange-cat';

  return (
    <div className={animClass} style={{ width: size, height: size, position: 'relative' }}>
      <svg viewBox="0 0 120 120" style={flipStyle} aria-label={character}>
        {/* Ground Shadow */}
        <ellipse cx="60" cy="109" rx="31" ry="5.5" fill="rgba(0,0,0,0.22)" />

        {/* Animated Tail */}
        <g className="pet-tail">
          <path
            d="M 86 88 Q 108 82 106 60 Q 105 51 98 53"
            fill="none"
            stroke={p.outline}
            strokeWidth="12.5"
            strokeLinecap="round"
          />
          <path
            d="M 86 88 Q 108 82 106 60 Q 105 51 98 53"
            fill="none"
            stroke={p.body}
            strokeWidth="8"
            strokeLinecap="round"
          />
          {p.stripes && (
            <path
              d="M 96 78 Q 103 73 105 66"
              fill="none"
              stroke={p.stripes}
              strokeWidth="4"
              strokeDasharray="4 5"
              strokeLinecap="round"
            />
          )}
          {p.spotsB && <circle cx="104" cy="64" r="3.5" fill={p.spotsB} />}
        </g>

        {/* Body */}
        <ellipse cx="58" cy="82" rx="28" ry="24" fill={p.body} stroke={p.outline} strokeWidth="2.6" />
        {/* Soft Belly */}
        <ellipse cx="58" cy="86" rx="16" ry="15" fill={p.belly} />

        {/* Body patterns */}
        {p.stripes && (
          <>
            <path d="M 34 75 Q 40 77 44 74" fill="none" stroke={p.stripes} strokeWidth="3" strokeLinecap="round" />
            <path d="M 33 84 Q 39 85 43 83" fill="none" stroke={p.stripes} strokeWidth="3" strokeLinecap="round" />
            <path d="M 74 75 Q 79 77 83 74" fill="none" stroke={p.stripes} strokeWidth="3" strokeLinecap="round" />
          </>
        )}
        {p.spotsA && p.spotsB && (
          <>
            <ellipse cx="39" cy="77" rx="7" ry="6" fill={p.spotsA} />
            <circle cx="77" cy="82" r="6" fill={p.spotsB} />
            <circle cx="44" cy="91" r="4" fill={p.spotsB} />
          </>
        )}

        {/* Cute Paws */}
        <ellipse className="pet-paw-l" cx="46" cy="102" rx="9" ry="6" fill={p.belly} stroke={p.outline} strokeWidth="2.2" />
        <ellipse className="pet-paw-r" cx="70" cy="102" rx="9" ry="6" fill={p.belly} stroke={p.outline} strokeWidth="2.2" />

        {/* Cat Head */}
        <g className="pet-head">
          {/* Left & Right Ears */}
          <path d="M 33 44 L 28 18 L 51 31 Z" fill={p.body} stroke={p.outline} strokeWidth="2.6" strokeLinejoin="round" />
          <path d="M 34 40 L 32 24 L 46 33 Z" fill={p.earInner} />

          <path d="M 85 44 L 90 18 L 67 31 Z" fill={p.spotsA ?? p.body} stroke={p.outline} strokeWidth="2.6" strokeLinejoin="round" />
          <path d="M 84 40 L 86 24 L 72 33 Z" fill={p.earInner} />

          {/* Round Fluffy Head */}
          <ellipse cx="59" cy="49" rx="30" ry="25" fill={p.body} stroke={p.outline} strokeWidth="2.6" />

          {/* Forehead Tabby Stripes (Orange Cat) */}
          {p.stripes && (
            <g stroke={p.stripes} strokeWidth="2.8" strokeLinecap="round">
              <line x1="59" y1="26" x2="59" y2="35" />
              <line x1="51" y1="28" x2="53" y2="35" />
              <line x1="67" y1="28" x2="65" y2="35" />
            </g>
          )}

          {/* Spotted Cat Face Patches */}
          {p.spotsA && p.spotsB && (
            <>
              <ellipse cx="42" cy="39" rx="10" ry="8" fill={p.spotsB} opacity="0.88" />
              <ellipse cx="77" cy="45" rx="8" ry="7" fill={p.spotsA} opacity="0.88" />
              <circle cx="59" cy="30" r="4" fill={p.spotsA} />
            </>
          )}

          {/* Cheeks */}
          <ellipse cx="40" cy="56" rx="5.5" ry="3.2" fill={p.cheek} />
          <ellipse cx="78" cy="56" rx="5.5" ry="3.2" fill={p.cheek} />

          {/* Whiskers */}
          <g stroke={p.outline} strokeWidth="1.6" strokeLinecap="round" opacity="0.75">
            <line x1="22" y1="50" x2="34" y2="52" />
            <line x1="21" y1="56" x2="34" y2="56" />
            <line x1="84" y1="52" x2="96" y2="50" />
            <line x1="84" y1="56" x2="97" y2="56" />
          </g>

          {/* Eyes by Mood */}
          {mood === 'happy' || mood === 'petted' || mood === 'hop' ? (
            <g fill="none" stroke={character === 'black-cat' ? '#facc15' : p.outline} strokeWidth="3" strokeLinecap="round">
              <path d="M 42 49 Q 47 42 52 49" />
              <path d="M 66 49 Q 71 42 76 49" />
            </g>
          ) : mood === 'climb' ? (
            <g>
              <circle cx="47" cy="48" r="5" fill={p.eye} />
              <circle cx="71" cy="48" r="5" fill={p.eye} />
              {!isDarkEye && (
                <>
                  <circle cx="47" cy="46.5" r="2.2" fill="#0f172a" />
                  <circle cx="71" cy="46.5" r="2.2" fill="#0f172a" />
                </>
              )}
              <circle cx="48.5" cy="46" r="1.5" fill="#ffffff" />
              <circle cx="72.5" cy="46" r="1.5" fill="#ffffff" />
            </g>
          ) : mood === 'chill' ? (
            <g fill="none" stroke={character === 'black-cat' ? '#facc15' : p.outline} strokeWidth="2.8" strokeLinecap="round">
              <path d="M 42 50 Q 47 54 52 50" />
              <path d="M 66 50 Q 71 54 76 50" />
            </g>
          ) : mood === 'judging' ? (
            <g>
              <circle cx="47" cy="50" r="4.8" fill={p.eye} />
              <circle cx="71" cy="50" r="4.8" fill={p.eye} />
              {!isDarkEye && (
                <>
                  <circle cx="48.5" cy="50" r="2.1" fill="#0f172a" />
                  <circle cx="72.5" cy="50" r="2.1" fill="#0f172a" />
                </>
              )}
              {/* Heavy unimpressed eyelids */}
              <rect x="40" y="43" width="14" height="6" rx="2" fill={p.spotsB ?? p.body} />
              <rect x="64" y="43" width="14" height="6" rx="2" fill={p.spotsA ?? p.body} />
              <line x1="41" y1="49" x2="53" y2="49" stroke={p.outline} strokeWidth="2.2" strokeLinecap="round" />
              <line x1="65" y1="49" x2="77" y2="49" stroke={p.outline} strokeWidth="2.2" strokeLinecap="round" />
            </g>
          ) : mood === 'panic' || mood === 'dragged' ? (
            <g>
              <circle cx="47" cy="49" r="6.8" fill="#ffffff" stroke={p.outline} strokeWidth="2" />
              <circle cx="71" cy="49" r="6.8" fill="#ffffff" stroke={p.outline} strokeWidth="2" />
              <circle cx="47" cy="49" r="2.1" fill="#0f172a" />
              <circle cx="71" cy="49" r="2.1" fill="#0f172a" />
              {mood === 'dragged' && (
                <g stroke={character === 'black-cat' ? '#facc15' : p.outline} strokeWidth="2.2" strokeLinecap="round">
                  <line x1="40" y1="39" x2="52" y2="42" />
                  <line x1="78" y1="39" x2="66" y2="42" />
                </g>
              )}
            </g>
          ) : (
            <g className="pet-eyes-blink">
              <circle cx="47" cy="49" r="5" fill={p.eye} />
              <circle cx="71" cy="49" r="5" fill={p.eye} />
              {!isDarkEye && (
                <>
                  <ellipse cx="47" cy="49" rx="2.1" ry="3.2" fill="#0f172a" />
                  <ellipse cx="71" cy="49" rx="2.1" ry="3.2" fill="#0f172a" />
                </>
              )}
              <circle cx="49" cy="47" r="1.6" fill="#ffffff" />
              <circle cx="73" cy="47" r="1.6" fill="#ffffff" />
            </g>
          )}

          {/* Nose & Cute Cat Mouth (:3) */}
          <polygon points="56,55 62,55 59,58.5" fill={p.nose} />
          {mood === 'panic' || mood === 'dragged' ? (
            <ellipse cx="59" cy="64" rx="5.4" ry="4.8" fill="#e11d48" stroke={p.outline} strokeWidth="1.6" />
          ) : (
            <path
              d="M 52 60 Q 55.5 64 59 60 Q 62.5 64 66 60"
              fill="none"
              stroke={character === 'black-cat' ? '#cbd5e1' : p.outline}
              strokeWidth="2.1"
              strokeLinecap="round"
            />
          )}
        </g>

        {/* Panic / Dragged sweat drop */}
        {(mood === 'panic' || mood === 'dragged') && (
          <path d="M 93 30 Q 97 38 93 42 Q 89 38 93 30 Z" fill="#38bdf8" stroke="#0284c7" strokeWidth="1.2" />
        )}
      </svg>
      <MoodParticles mood={mood} />
    </div>
  );
};

const MoodParticles: React.FC<{ mood: PetMood }> = ({ mood }) => {
  if (mood === 'chill') {
    return <div className="pet-particle pet-zzz">Zzz</div>;
  }
  if (mood === 'petted') {
    return <div className="pet-particle pet-hearts">♥ ♥</div>;
  }
  if (mood === 'happy') {
    return <div className="pet-particle pet-sparkles">✨ ★</div>;
  }
  if (mood === 'dragged') {
    return <div className="pet-particle pet-alert">‼️</div>;
  }
  return null;
};
