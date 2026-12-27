import React from "react";

interface FlagIconProps {
  className?: string;
  size?: number;
}

export const JapaneseFlagIcon: React.FC<FlagIconProps> = ({ className = "", size = 20 }) => (
  <svg
    width={size}
    height={size}
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    className={className}
  >
    <g clipPath="url(#JP_svg__a)">
      <path
        d="M12 24c6.627 0 12-5.373 12-12S18.627 0 12 0 0 5.373 0 12s5.373 12 12 12Z"
        fill="#F0F0F0"
      />
      <path
        d="M12 17.218a5.217 5.217 0 1 0 0-10.435 5.217 5.217 0 0 0 0 10.435Z"
        fill="#D80027"
      />
    </g>
    <defs>
      <clipPath id="JP_svg__a">
        <path fill="#fff" d="M0 0h24v24H0z" />
      </clipPath>
    </defs>
  </svg>
);


