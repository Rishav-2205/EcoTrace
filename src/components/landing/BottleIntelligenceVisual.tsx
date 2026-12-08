import React, { useState } from 'react';
import { cn } from '@/lib/utils';

type ComponentKey = 'body' | 'cap' | 'label';

const COMPONENTS: Record<
  ComponentKey,
  { name: string; material: string; role: string }
> = {
  body: {
    name: 'Bottle Body',
    material: 'PET',
    role: 'Primary container',
  },
  cap: {
    name: 'Bottle Cap',
    material: 'HDPE',
    role: 'Primary closure',
  },
  label: {
    name: 'Bottle Label',
    material: 'PP',
    role: 'Product label',
  },
};

export function BottleIntelligenceVisual() {
  const [selected, setSelected] = useState<ComponentKey>('body');
  const [hovered, setHovered] = useState<ComponentKey | null>(null);

  const active = COMPONENTS[selected];
  const hoveredInfo = hovered ? COMPONENTS[hovered] : null;

  const handlePointerEnter =
    (key: ComponentKey) => (e: React.PointerEvent<Element>) => {
      if (e.pointerType === 'touch') return;
      setHovered(key);
    };

  const handlePointerLeave = (key: ComponentKey) => () => {
    setHovered((prev) => (prev === key ? null : prev));
  };

  const handleKeyDown =
    (key: ComponentKey) => (e: React.KeyboardEvent<SVGGElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setSelected(key);
      }
    };

  const isSelected = (key: ComponentKey) => selected === key;
  const isHoveredOnly = (key: ComponentKey) => hovered === key && selected !== key;
  const isBodyHovered = hovered === 'body';

  // Exact Bottle Body outer contour (neck collar + shoulders + cylindrical body + base),
  // with the Bottle Label rectangle (45,136 -> 135,199) excluded via evenodd fillRule.
  const BODY_SILHOUETTE_PATH =
    'M73 46 L73 57 C73 68 45 81 44 103 L44 128 C44 132 46 135 46 139 L46 198 C46 202 44 205 44 209 L44 242 C44 254 53 262 65 262 L115 262 C127 262 136 254 136 242 L136 209 C136 205 134 202 134 198 L134 139 C134 135 136 132 136 128 L136 103 C135 81 107 68 107 57 L107 46 Z';
  const BODY_HOTSPOT_PATH = `${BODY_SILHOUETTE_PATH} M67 41 H113 V46 H67 Z M45 136 H135 V199 H45 Z`;

  return (
    <div className="rounded-xl border border-border bg-surface p-5 sm:p-6 shadow-soft">
      <div className="flex items-center justify-between border-b border-border pb-3">
        <span className="text-xs font-medium text-foreground">
          AquaPure PET Water Bottle
        </span>
        <span className="text-[11px] text-muted-foreground">3 components</span>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-12 items-center">
        {/* Realistic Interactive Vector PET Water Bottle */}
        <div className="sm:col-span-5 flex flex-col items-center justify-center py-1">
          <svg
            viewBox="0 0 180 280"
            className="h-60 w-40 select-none overflow-visible"
            role="group"
            aria-label="Interactive AquaPure PET water bottle components"
          >
            <defs>
              {/* Lightly tinted translucent PET gradient */}
              <linearGradient id="petBodyTint" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="var(--accent-secondary)" stopOpacity="0.14" />
                <stop offset="30%" stopColor="var(--accent-primary)" stopOpacity="0.04" />
                <stop offset="72%" stopColor="var(--accent-secondary)" stopOpacity="0.07" />
                <stop offset="100%" stopColor="var(--accent-primary)" stopOpacity="0.16" />
              </linearGradient>

              <linearGradient id="petBodySelectedTint" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity="0.22" />
                <stop offset="35%" stopColor="var(--accent-secondary)" stopOpacity="0.08" />
                <stop offset="70%" stopColor="var(--accent-primary)" stopOpacity="0.11" />
                <stop offset="100%" stopColor="var(--accent-primary)" stopOpacity="0.24" />
              </linearGradient>

              <linearGradient id="petBodyHoverTint" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity="0.34" />
                <stop offset="35%" stopColor="var(--accent-secondary)" stopOpacity="0.16" />
                <stop offset="70%" stopColor="var(--accent-primary)" stopOpacity="0.20" />
                <stop offset="100%" stopColor="var(--accent-primary)" stopOpacity="0.36" />
              </linearGradient>

              {/* Specular vertical sheen */}
              <linearGradient id="petSheen" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.55" />
                <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.08" />
              </linearGradient>

              {/* HDPE Cap gradient */}
              <linearGradient id="hdpeCapGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity="0.22" />
                <stop offset="45%" stopColor="var(--accent-secondary)" stopOpacity="0.14" />
                <stop offset="100%" stopColor="var(--accent-primary)" stopOpacity="0.28" />
              </linearGradient>

              {/* PP Label gradient */}
              <linearGradient id="ppLabelGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="var(--bg-muted)" stopOpacity="0.95" />
                <stop offset="50%" stopColor="var(--bg-surface)" stopOpacity="0.98" />
                <stop offset="100%" stopColor="var(--bg-muted)" stopOpacity="0.92" />
              </linearGradient>

              {/* Clip path for clean inner green tint on Body */}
              <clipPath id="petBodyClip">
                <path d={BODY_SILHOUETTE_PATH} />
              </clipPath>
            </defs>

            {/* Subtle grounded shadow */}
            <ellipse
              cx="90"
              cy="266"
              rx="42"
              ry="4.5"
              fill="var(--text-secondary)"
              fillOpacity="0.14"
              className="pointer-events-none"
            />

            {/* 1. Bottle Body — PET */}
            <g
              role="button"
              tabIndex={0}
              aria-label="Select Bottle Body (PET)"
              aria-pressed={isSelected('body')}
              onPointerEnter={handlePointerEnter('body')}
              onPointerLeave={handlePointerLeave('body')}
              onClick={() => setSelected('body')}
              onKeyDown={handleKeyDown('body')}
              className="cursor-pointer focus:outline-none focus-visible:[&_.focus-ring]:opacity-100"
            >
              {/* Visible contoured PET bottle silhouette */}
              <path
                d={BODY_SILHOUETTE_PATH}
                fill={
                  isBodyHovered
                    ? 'url(#petBodyHoverTint)'
                    : isSelected('body')
                    ? 'url(#petBodySelectedTint)'
                    : 'url(#petBodyTint)'
                }
                stroke={
                  isSelected('body') || isBodyHovered
                    ? 'var(--accent-primary)'
                    : 'var(--accent-secondary)'
                }
                strokeOpacity={isBodyHovered || isSelected('body') ? 1 : 0.65}
                strokeWidth={isBodyHovered ? 2.4 : isSelected('body') ? 2.1 : 1.5}
                className="pointer-events-none transition-all duration-150"
              />

              {/* Noticeable translucent green fill & subtle inner tint clipped inside body */}
              <path
                d={BODY_SILHOUETTE_PATH}
                clipPath="url(#petBodyClip)"
                fill="var(--accent-primary)"
                fillOpacity={isBodyHovered ? (isSelected('body') ? 0.12 : 0.18) : 0}
                stroke="var(--accent-secondary)"
                strokeOpacity={isBodyHovered ? 0.5 : 0}
                strokeWidth="5"
                className="pointer-events-none transition-all duration-150"
              />

              {/* Keyboard focus ring */}
              <path
                d="M71 44 L71 56 C71 67 42 80 41 103 L41 242 C41 256 51 265 65 265 L115 265 C129 265 139 256 139 242 L139 103 C138 80 109 67 109 56 L109 44 Z"
                fill="none"
                stroke="var(--accent-primary)"
                strokeWidth="1.5"
                strokeDasharray="3 2"
                className="focus-ring opacity-0 pointer-events-none transition-opacity"
              />

              {/* Bottle Neck Finish / Collar (part of PET body) */}
              <rect
                x="67"
                y="41"
                width="46"
                height="5"
                rx="2"
                fill={isBodyHovered ? 'var(--accent-primary)' : 'var(--bg-surface)'}
                fillOpacity={isBodyHovered ? 0.2 : 0.82}
                stroke={
                  isSelected('body') || isBodyHovered
                    ? 'var(--accent-primary)'
                    : 'var(--accent-secondary)'
                }
                strokeOpacity={isBodyHovered || isSelected('body') ? 0.95 : 0.6}
                strokeWidth={isBodyHovered ? 1.5 : 1.2}
                className="pointer-events-none transition-all duration-150"
              />

              {/* Subtle structural bottle shoulder & base ribs */}
              <path
                d="M49 112 Q90 117 131 112"
                fill="none"
                stroke="var(--accent-primary)"
                strokeOpacity={isBodyHovered ? 0.48 : 0.22}
                strokeWidth="1"
                className="pointer-events-none transition-opacity duration-150"
              />
              <path
                d="M48 220 Q90 225 132 220"
                fill="none"
                stroke="var(--accent-primary)"
                strokeOpacity={isBodyHovered ? 0.48 : 0.22}
                strokeWidth="1"
                className="pointer-events-none transition-opacity duration-150"
              />
              <path
                d="M48 235 Q90 240 132 235"
                fill="none"
                stroke="var(--accent-primary)"
                strokeOpacity={isBodyHovered ? 0.4 : 0.18}
                strokeWidth="1"
                className="pointer-events-none transition-opacity duration-150"
              />

              {/* Left translucent specular reflection */}
              <path
                d="M55 98 C53 106 53 118 53 128 M53 208 L53 240 C53 248 58 253 66 254"
                fill="none"
                stroke="url(#petSheen)"
                strokeWidth="2.6"
                strokeLinecap="round"
                className="pointer-events-none"
              />
              {/* Right delicate highlight */}
              <path
                d="M126 104 L126 124 M126 212 L126 240"
                fill="none"
                stroke="url(#petSheen)"
                strokeWidth="1.4"
                strokeLinecap="round"
                className="pointer-events-none"
              />
              {/* Bottom petaloid contour hint */}
              <path
                d="M66 256 Q90 250 114 256"
                fill="none"
                stroke="var(--accent-primary)"
                strokeOpacity={isBodyHovered ? 0.4 : 0.2}
                strokeWidth="1"
                className="pointer-events-none transition-opacity duration-150"
              />

              {/* Dedicated precise Body hotspot path (excludes label region via evenodd) */}
              <path
                d={BODY_HOTSPOT_PATH}
                fill="transparent"
                fillRule="evenodd"
                pointerEvents="all"
              />
            </g>

            {/* 2. Bottle Cap — HDPE */}
            <g
              role="button"
              tabIndex={0}
              aria-label="Select Bottle Cap (HDPE)"
              aria-pressed={isSelected('cap')}
              onPointerEnter={handlePointerEnter('cap')}
              onPointerLeave={handlePointerLeave('cap')}
              onClick={() => setSelected('cap')}
              onKeyDown={handleKeyDown('cap')}
              className="cursor-pointer focus:outline-none focus-visible:[&_.focus-ring]:opacity-100"
            >
              <rect
                x="69"
                y="15"
                width="42"
                height="22"
                rx="4"
                fill="url(#hdpeCapGrad)"
                stroke={
                  isSelected('cap') || isHoveredOnly('cap')
                    ? 'var(--accent-primary)'
                    : 'var(--accent-secondary)'
                }
                strokeOpacity={isSelected('cap') ? 1 : isHoveredOnly('cap') ? 0.9 : 0.75}
                strokeWidth={isSelected('cap') ? 2.2 : isHoveredOnly('cap') ? 1.9 : 1.5}
                className="transition-all duration-150"
              />
              {/* Translucent hover overlay */}
              <rect
                x="69"
                y="15"
                width="42"
                height="22"
                rx="4"
                fill="var(--accent-primary)"
                fillOpacity={isSelected('cap') ? 0.12 : isHoveredOnly('cap') ? 0.14 : 0}
                className="pointer-events-none transition-opacity duration-150"
              />
              {/* Tamper-evident cap band */}
              <rect
                x="68"
                y="36"
                width="44"
                height="5"
                rx="1.5"
                fill="var(--accent-primary)"
                fillOpacity={isSelected('cap') ? 0.3 : isHoveredOnly('cap') ? 0.24 : 0.16}
                stroke={
                  isSelected('cap') || isHoveredOnly('cap')
                    ? 'var(--accent-primary)'
                    : 'var(--accent-secondary)'
                }
                strokeOpacity={isSelected('cap') ? 0.95 : isHoveredOnly('cap') ? 0.85 : 0.6}
                strokeWidth="1.2"
                className="transition-all duration-150"
              />
              {/* Vertical cap grip ribs */}
              {[75, 81, 87, 93, 99, 105].map((x) => (
                <line
                  key={x}
                  x1={x}
                  y1="19"
                  x2={x}
                  y2="33"
                  stroke="var(--accent-primary)"
                  strokeOpacity={isSelected('cap') ? 0.6 : isHoveredOnly('cap') ? 0.5 : 0.35}
                  strokeWidth="1.2"
                  strokeLinecap="round"
                  className="pointer-events-none"
                />
              ))}
              {/* Keyboard focus ring */}
              <rect
                x="65"
                y="12"
                width="50"
                height="32"
                rx="5"
                fill="none"
                stroke="var(--accent-primary)"
                strokeWidth="1.5"
                strokeDasharray="3 2"
                className="focus-ring opacity-0 pointer-events-none transition-opacity"
              />
            </g>

            {/* 3. Bottle Label — PP */}
            <g
              role="button"
              tabIndex={0}
              aria-label="Select Bottle Label (PP)"
              aria-pressed={isSelected('label')}
              onPointerEnter={handlePointerEnter('label')}
              onPointerLeave={handlePointerLeave('label')}
              onClick={() => setSelected('label')}
              onKeyDown={handleKeyDown('label')}
              className="cursor-pointer focus:outline-none focus-visible:[&_.focus-ring]:opacity-100"
            >
              <rect
                x="45"
                y="136"
                width="90"
                height="63"
                rx="3"
                fill="url(#ppLabelGrad)"
                stroke={
                  isSelected('label') || isHoveredOnly('label')
                    ? 'var(--accent-primary)'
                    : 'var(--accent-secondary)'
                }
                strokeOpacity={isSelected('label') ? 1 : isHoveredOnly('label') ? 0.9 : 0.7}
                strokeWidth={isSelected('label') ? 2.2 : isHoveredOnly('label') ? 1.9 : 1.5}
                className="transition-all duration-150"
              />
              {/* Translucent hover / selected overlay */}
              <rect
                x="45"
                y="136"
                width="90"
                height="63"
                rx="3"
                fill="var(--accent-primary)"
                fillOpacity={isSelected('label') ? 0.09 : isHoveredOnly('label') ? 0.11 : 0}
                className="pointer-events-none transition-opacity duration-150"
              />
              {/* Subtle green accent band on label */}
              <rect
                x="46"
                y="137"
                width="88"
                height="5"
                rx="1"
                fill="var(--accent-primary)"
                fillOpacity={isSelected('label') ? 0.28 : isHoveredOnly('label') ? 0.22 : 0.15}
                className="pointer-events-none transition-opacity duration-150"
              />
              <text
                x="90"
                y="165"
                textAnchor="middle"
                fill="var(--text-primary)"
                fontSize="11"
                fontWeight="600"
                letterSpacing="-0.01em"
                className="pointer-events-none"
              >
                AquaPure
              </text>
              <text
                x="90"
                y="180"
                textAnchor="middle"
                fill="var(--text-secondary)"
                fontSize="8.5"
                fontWeight="500"
                className="pointer-events-none"
              >
                PET Water Bottle
              </text>
              {/* Keyboard focus ring */}
              <rect
                x="42"
                y="133"
                width="96"
                height="69"
                rx="4"
                fill="none"
                stroke="var(--accent-primary)"
                strokeWidth="1.5"
                strokeDasharray="3 2"
                className="focus-ring opacity-0 pointer-events-none transition-opacity"
              />
            </g>
          </svg>

          {/* Compact hover readout near bottle (only visible while hovering) */}
          <div className="mt-1.5 h-5 flex items-center justify-center">
            {hoveredInfo ? (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-primary/40 bg-accent/60 px-2.5 py-0.5 text-[11px] font-medium text-foreground transition-opacity">
                <span>
                  {hoveredInfo.name} —{' '}
                  <span className="font-mono font-semibold text-primary">
                    {hoveredInfo.material}
                  </span>
                </span>
              </span>
            ) : (
              <span className="text-[11px] text-muted-foreground">
                {active.name} — {active.material}
              </span>
            )}
          </div>
        </div>

        {/* Three Component Selectors */}
        <div className="sm:col-span-7 space-y-2.5">
          {(['body', 'cap', 'label'] as ComponentKey[]).map((key) => {
            const item = COMPONENTS[key];
            const itemSelected = isSelected(key);
            const itemHovered = isHoveredOnly(key);
            return (
              <button
                key={key}
                type="button"
                aria-pressed={itemSelected}
                onPointerEnter={handlePointerEnter(key)}
                onPointerLeave={handlePointerLeave(key)}
                onClick={() => setSelected(key)}
                className={cn(
                  'w-full flex items-center justify-between rounded-lg border px-4 py-3 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  itemSelected
                    ? 'border-primary bg-accent/55 shadow-soft'
                    : itemHovered
                    ? 'border-primary/60 bg-accent/25'
                    : 'border-border bg-background hover:bg-muted/60 hover:border-primary/40'
                )}
              >
                <div>
                  <div className="text-xs font-medium text-foreground">{item.name}</div>
                  <div className="text-[11px] text-muted-foreground">{item.role}</div>
                </div>
                <span className="font-mono text-xs font-semibold text-primary">
                  {item.material}
                </span>
              </button>
            );
          })}

          <div className="pt-2.5 text-xs text-muted-foreground border-t border-border flex items-center justify-between">
            <span>
              Selected:{' '}
              <span className="text-foreground font-medium">{active.name}</span>
            </span>
            <span className="font-mono text-[11px] font-semibold text-primary">
              {active.material}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
