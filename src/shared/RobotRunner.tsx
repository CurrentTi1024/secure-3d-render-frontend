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
      viewBox={compact ? "10 -6 76 68" : "0 -6 160 78"}
      aria-hidden="true"
      focusable="false"
      fill="none"
    >
      <g className="robot-runner-world">
        <rect x="2" y="2" width="156" height="65" rx="13" fill="#F2F8FF" />
        <g fill="#FFFFFF" stroke="#D9EAFB" strokeWidth="0.8">
          <path d="M9 16a5 5 0 0 1 5-5 7 7 0 0 1 13 2 4 4 0 0 1 1 8H11a3 3 0 0 1-2-5Z" />
          <path d="M104 12a4 4 0 0 1 7-3 5 5 0 0 1 9 3 4 4 0 0 1 0 8h-15a4 4 0 0 1-1-8Z" />
        </g>
        <path
          d="M3 55Q15 37 28 55Q43 32 61 55Q79 39 94 55Q118 33 140 55Q149 46 157 55V62H3Z"
          fill="#D4F1E3"
        />
        <path d="M5 55H155V62Q155 66 151 66H9Q5 66 5 62Z" fill="#D5B999" />
        <path d="M5 54H155V58H5Z" fill="#69C58D" />
        <path
          d="M5 53.5H155"
          stroke="#2D986E"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <g
          className="robot-runner-ground"
          stroke="#B78D68"
          strokeWidth="1"
          opacity=".55"
        >
          <path d="M10 60v3m13-3v3m13-3v3m13-3v3m13-3v3m13-3v3m13-3v3m13-3v3m13-3v3m13-3v3m13-3v3" />
        </g>
        <g
          className="robot-runner-speed"
          stroke="#8DC9E8"
          strokeWidth="1.5"
          strokeLinecap="round"
        >
          <path d="M12 34h9M8 39h8M15 44h5" />
        </g>
      </g>
      <g className="robot-runner-target prompt-check-cube">
        <path
          d="M119 39c-1 7-5 11-12 12 7 1 11 5 12 12 1-7 5-11 12-12-7-1-11-5-12-12Z"
          fill="#E6A835"
          opacity=".17"
          transform="translate(0 -16)"
        />
        <path
          d="m119 22 11-6 11 6v13l-11 6-11-6Z"
          fill="#FFCF56"
          stroke="#A76B29"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="m119 22 11 6 11-6-11-6Z" fill="#FFF2A8" />
        <path d="m130 28 11-6v13l-11 6Z" fill="#E9A841" />
        <path
          d="m119 22 11 6 11-6m-11 6v13"
          stroke="#A76B29"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path d="m124 27 3 2v4l-3-2Z" fill="#FFF8D1" />
        <g className="robot-runner-sparkle" fill="#F3B940">
          <path d="M146 9c0 4-2 6-6 6 4 0 6 2 6 6 0-4 2-6 6-6-4 0-6-2-6-6Z" />
          <path
            d="M111 12v5m-2.5-2.5h5"
            stroke="#F3B940"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </g>
      </g>
      <g className="robot-runner-chase prompt-check-bot">
        <ellipse
          className="robot-runner-shadow"
          cx="49"
          cy="54"
          rx="19"
          ry="3"
          fill="#265C45"
          opacity=".20"
        />
        <g className="robot-runner-body">
          <g className="robot-runner-leg-a prompt-check-leg-a">
            <path
              d="m42 43-2 6-4 2"
              stroke="#274B78"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M34 48h6l4 4v2H31v-2Z"
              fill="#DA594E"
              stroke="#843B40"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <path d="M32 52h11" stroke="#FFE5CF" strokeWidth="1.2" />
          </g>
          <g className="robot-runner-leg-b prompt-check-leg-b">
            <path
              d="m55 43 2 7 5 1"
              stroke="#274B78"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M54 49h7l5 3v2H54Z"
              fill="#F96D65"
              stroke="#843B40"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <path d="M55 52h10" stroke="#FFE5CF" strokeWidth="1.2" />
          </g>
          <g className="robot-runner-arm-a">
            <path
              d="m36 34-8 5-4-4"
              stroke="#265C8C"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle
              cx="24"
              cy="35"
              r="4"
              fill="#FFE6B2"
              stroke="#274B78"
              strokeWidth="1.3"
            />
          </g>
          <rect
            x="34"
            y="28"
            width="27"
            height="19"
            rx="7"
            fill="#368BD8"
            stroke="#234B75"
            strokeWidth="1.8"
          />
          <path d="M38 35h19v7H38Z" fill="#2C71B9" />
          <rect x="41" y="34" width="14" height="7" rx="3.5" fill="#70E0C8" />
          <path d="m48 33-3 5h3l-1 4 5-6h-3Z" fill="#FFF7BC" />
          <circle cx="38" cy="31" r="2.2" fill="#FFE091" />
          <g className="robot-runner-arm-b">
            <path
              d="m59 33 8 5 6-6"
              stroke="#398BC9"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle
              cx="73"
              cy="32"
              r="4"
              fill="#FFF1CD"
              stroke="#274B78"
              strokeWidth="1.3"
            />
            <path
              d="m71 29 2-1"
              stroke="#FFF"
              strokeWidth="1.1"
              strokeLinecap="round"
            />
          </g>
          <g className="robot-runner-head">
            <path
              d="M48 10 45 7"
              stroke="#274B78"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
            <circle
              cx="45"
              cy="7"
              r="2.8"
              fill="#FFDC76"
              stroke="#A76B29"
              strokeWidth="1.3"
            />
            <rect
              x="25"
              y="10"
              width="43"
              height="29"
              rx="12"
              fill="#FEFEFF"
              stroke="#234B75"
              strokeWidth="1.9"
            />
            <path
              d="M26 20q1-10 12-10h18q10 0 11 10Z"
              fill="#F96D64"
              stroke="#A64145"
              strokeWidth="1.3"
            />
            <path
              d="M35 13h18"
              stroke="#FFB0A4"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <circle
              cx="26"
              cy="26"
              r="4.5"
              fill="#FFCF56"
              stroke="#234B75"
              strokeWidth="1.3"
            />
            <rect x="33" y="21" width="32" height="14" rx="7" fill="#203B5A" />
            <g className="robot-runner-eyes" fill="#A5F5E0">
              <rect x="47" y="24" width="3.7" height="5.8" rx="1.85" />
              <rect x="57" y="24" width="3.7" height="5.8" rx="1.85" />
            </g>
            <path
              d="M51 31q2.6 2.5 5.2 0"
              stroke="#A5F5E0"
              strokeWidth="1.1"
              strokeLinecap="round"
            />
            <circle cx="40" cy="31" r="1.7" fill="#F58A8A" opacity=".9" />
            <circle cx="63" cy="30" r="1.2" fill="#F58A8A" opacity=".9" />
          </g>
        </g>
        <g className="robot-runner-dust" fill="#C7A481">
          <circle cx="13" cy="50" r="2.3" />
          <circle cx="19" cy="47" r="1.8" />
          <circle cx="23" cy="52" r="1.2" />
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
