import React from 'react';
import { MATERIAL_CONFIG } from '../game/blocks';
import type { BlockBlueprint } from '../game/types';

interface BlockPreviewSvgProps {
  blueprint: BlockBlueprint;
  size?: number;
}

export const BlockPreviewSvg: React.FC<BlockPreviewSvgProps> = ({
  blueprint,
  size = 52,
}) => {
  const mat = MATERIAL_CONFIG[blueprint.material];
  const rotDeg = blueprint.rotationSteps * 90;

  return (
    <div
      className="flex items-center justify-center rounded-xl bg-slate-100 border border-slate-200 shrink-0"
      style={{ width: size, height: size }}
      aria-label={`${mat.label} ${blueprint.label}`}
    >
      <svg
        width={size - 12}
        height={size - 12}
        viewBox="-55 -55 110 110"
        className="overflow-visible"
      >
        <g transform={`rotate(${rotDeg})`}>
          {blueprint.shape === 'l_shape' ? (
            <path
              d="M -32 -28 L -10 -28 L -10 10 L 32 10 L 32 28 L -32 28 Z"
              fill={mat.fill}
              stroke={mat.stroke}
              strokeWidth="4"
              strokeLinejoin="round"
            />
          ) : blueprint.shape === 't_shape' ? (
            <path
              d="M -38 -24 L 38 -24 L 38 -4 L 11 -4 L 11 28 L -11 28 L -11 -4 L -38 -4 Z"
              fill={mat.fill}
              stroke={mat.stroke}
              strokeWidth="4"
              strokeLinejoin="round"
            />
          ) : blueprint.shape === 'wedge' ? (
            <polygon
              points="-26,-16 26,-16 40,16 -40,16"
              fill={mat.fill}
              stroke={mat.stroke}
              strokeWidth="4"
              strokeLinejoin="round"
            />
          ) : blueprint.shape === 'pillar' ? (
            <rect
              x="-14"
              y="-36"
              width="28"
              height="72"
              rx="4"
              fill={mat.fill}
              stroke={mat.stroke}
              strokeWidth="4"
            />
          ) : blueprint.shape === 'cube' ? (
            <rect
              x="-24"
              y="-24"
              width="48"
              height="48"
              rx="5"
              fill={mat.fill}
              stroke={mat.stroke}
              strokeWidth="4"
            />
          ) : blueprint.shape === 'slab' ? (
            <rect
              x="-36"
              y="-16"
              width="72"
              height="32"
              rx="4"
              fill={mat.fill}
              stroke={mat.stroke}
              strokeWidth="4"
            />
          ) : (
            <rect
              x="-44"
              y="-12"
              width="88"
              height="24"
              rx="4"
              fill={mat.fill}
              stroke={mat.stroke}
              strokeWidth="4"
            />
          )}
        </g>
      </svg>
    </div>
  );
};
