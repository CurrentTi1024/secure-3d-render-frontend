import "./robot-runner.css";

type Props = {
  running?: boolean;
  className?: string;
  compact?: boolean;
};

/** Purely decorative, original platform-game character; never an estimate of progress. */
export function RobotRunner({
  running = true,
  className = "",
  compact = false,
}: Props) {
  return (
    <svg
      className={`robot-runner ${running ? "robot-runner-live" : ""} ${compact ? "robot-runner-compact" : ""} ${className}`}
      viewBox="0 0 160 72"
      aria-hidden="true"
      focusable="false"
      fill="none"
    >
      <g className="robot-runner-world">
        <path d="M2 53H158V64H2Z" fill="#E7F5E9" />
        <path
          d="M2 53H158"
          stroke="#74C99C"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M18 52V47H25V52M95 52V46H104V52M141 52V48H148V52"
          fill="#B2E3BA"
        />
        <g fill="#D8EBFF">
          <path d="M10 13a7 7 0 0 1 7-7 8 8 0 0 1 14 4 5 5 0 0 1 3 10H10a4 4 0 0 1 0-7Z" />
          <path d="M119 12a5 5 0 0 1 8-4 6 6 0 0 1 11 4 4 4 0 0 1 1 7h-19a4 4 0 0 1-1-7Z" />
        </g>
        <path
          d="M7 62h20m8 0h21m9 0h20m8 0h21m8 0h25"
          stroke="#C9E7C9"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </g>
      <g className="robot-runner-target prompt-check-cube">
        <path
          d="m124 18 9-5 9 5v12l-9 5-9-5Z"
          fill="#FFCF56"
          stroke="#B77920"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="m124 18 9 5 9-5m-9 5v12"
          stroke="#FFF6CC"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M145 9v6m-3-3h6"
          stroke="#E69339"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </g>
      <g className="robot-runner-chase prompt-check-bot">
        <ellipse
          cx="47"
          cy="53"
          rx="16"
          ry="2.6"
          fill="#3B7050"
          opacity=".19"
        />
        <g className="robot-runner-body">
          <g className="robot-runner-leg-a prompt-check-leg-a">
            <path
              d="M41 43v7l-5 2"
              stroke="#244B77"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <path
              d="M34 51h7v3h-8Z"
              fill="#EF645C"
              stroke="#A64145"
              strokeWidth="1.3"
              strokeLinejoin="round"
            />
          </g>
          <g className="robot-runner-leg-b prompt-check-leg-b">
            <path
              d="M53 43v7l4 2"
              stroke="#244B77"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <path
              d="M51 51h8l2 3H51Z"
              fill="#EF645C"
              stroke="#A64145"
              strokeWidth="1.3"
              strokeLinejoin="round"
            />
          </g>
          <g className="robot-runner-arm-a">
            <path
              d="m36 34-7 8-5-2"
              stroke="#2D6794"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle
              cx="24"
              cy="40"
              r="3.2"
              fill="#FFF2D5"
              stroke="#244B77"
              strokeWidth="1.2"
            />
          </g>
          <rect
            x="36"
            y="29"
            width="22"
            height="17"
            rx="6"
            fill="#3A9DE0"
            stroke="#244B77"
            strokeWidth="1.7"
          />
          <rect x="41" y="34" width="12" height="6" rx="2" fill="#75DDCA" />
          <path d="m47 33-3 5h3l-1 4 5-6h-3Z" fill="#FFF3B2" />
          <g className="robot-runner-arm-b">
            <path
              d="m57 34 7-4 3 3"
              stroke="#2D6794"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle
              cx="67"
              cy="33"
              r="3.2"
              fill="#FFF2D5"
              stroke="#244B77"
              strokeWidth="1.2"
            />
          </g>
          <path
            d="M46 13V7"
            stroke="#244B77"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle
            cx="46"
            cy="6"
            r="3.2"
            fill="#FFCA58"
            stroke="#B77920"
            strokeWidth="1.3"
          />
          <rect
            x="29"
            y="12"
            width="34"
            height="25"
            rx="9"
            fill="#FDFEFF"
            stroke="#244B77"
            strokeWidth="1.8"
          />
          <path
            d="M29 20a8 8 0 0 1 8-8h18a8 8 0 0 1 8 8Z"
            fill="#F96D64"
            stroke="#A64145"
            strokeWidth="1.3"
          />
          <rect x="33" y="22" width="26" height="11" rx="5.5" fill="#244B77" />
          <g fill="#99F5E2">
            <circle cx="41" cy="27" r="1.8" />
            <circle cx="51" cy="27" r="1.8" />
          </g>
          <path
            d="M44 30q2 2 4 0"
            stroke="#B9F7E9"
            strokeWidth="1.1"
            strokeLinecap="round"
          />
          <circle
            cx="29"
            cy="27"
            r="3"
            fill="#FFCF56"
            stroke="#244B77"
            strokeWidth="1.2"
          />
        </g>
        <g className="robot-runner-dust" fill="#C0B6A1">
          <circle cx="16" cy="49" r="2.2" />
          <circle cx="10" cy="44" r="1.5" />
          <circle cx="21" cy="52" r="1.4" />
        </g>
      </g>
    </svg>
  );
}

/** Visible text stays meaningful when motion is disabled. */
export function RobotLoading({
  label,
  compact = false,
}: {
  label: string;
  compact?: boolean;
}) {
  return (
    <span
      className={`robot-loading ${compact ? "robot-loading-inline" : ""}`}
      role="status"
    >
      <RobotRunner compact={compact} />
      <span>{label}</span>
    </span>
  );
}
