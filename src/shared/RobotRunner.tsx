import { useId } from "react";
import "./robot-runner.css";

type Props = {
  running?: boolean;
  className?: string;
  compact?: boolean;
};

/** Original miniature industrial robot; decorative, never an estimate of progress. */
export function RobotRunner({
  running = true,
  className = "",
  compact = false,
}: Props) {
  const prefix = useId();
  const paint = (name: string) => `url(#${prefix}-${name})`;
  return (
    <svg
      className={`robot-runner ${running ? "robot-runner-live" : ""} ${compact ? "robot-runner-compact" : ""} ${className}`}
      viewBox={compact ? "15 -5 68 71" : "0 -5 160 77"}
      aria-hidden="true"
      focusable="false"
      fill="none"
    >
      <defs>
        <linearGradient
          id={`${prefix}-shell`}
          x1="0%"
          x2="80%"
          y1="0%"
          y2="100%"
        >
          <stop stopColor="#FFFFFF" />
          <stop offset=".5" stopColor="#E0EAF2" />
          <stop offset="1" stopColor="#9EAFBF" />
        </linearGradient>
        <linearGradient
          id={`${prefix}-metal`}
          x1="0%"
          x2="100%"
          y1="0%"
          y2="100%"
        >
          <stop stopColor="#71899E" />
          <stop offset=".5" stopColor="#263E53" />
          <stop offset="1" stopColor="#405A70" />
        </linearGradient>
        <linearGradient
          id={`${prefix}-blue`}
          x1="0%"
          x2="100%"
          y1="0%"
          y2="100%"
        >
          <stop stopColor="#4CABE7" />
          <stop offset="1" stopColor="#176DB6" />
        </linearGradient>
        <linearGradient
          id={`${prefix}-visor`}
          x1="0%"
          x2="30%"
          y1="0%"
          y2="100%"
        >
          <stop stopColor="#314B61" />
          <stop offset=".7" stopColor="#142C3E" />
          <stop offset="1" stopColor="#0D2030" />
        </linearGradient>
        <radialGradient id={`${prefix}-halo`}>
          <stop stopColor="#74C9F4" stopOpacity=".24" />
          <stop offset="1" stopColor="#74C9F4" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className="robot-runner-world">
        <ellipse cx="82" cy="32" rx="72" ry="35" fill={paint("halo")} />
        <path
          d="M2 56H158M12 61H149M27 66H137M28 52l-17 14M52 52 43 66M76 52l-1 14M100 52l5 14M124 52l12 14"
          stroke="#9EB9D2"
          strokeWidth=".65"
          opacity=".6"
        />
        <path d="M2 56H158" stroke="#7C9DB9" strokeWidth=".9" opacity=".75" />
        <g
          className="robot-runner-speed"
          stroke="#68ACCF"
          strokeWidth="1.1"
          strokeLinecap="round"
        >
          <path d="M7 31h14M3 36h9M12 42h7" />
        </g>
        <g stroke="#9AB3CA" strokeWidth=".8" fill="#DCE7F0">
          <path
            d="M9 9h7M9 9v7M151 9h-7M151 9v7M151 48v5h-5M9 48v5h5"
            fill="none"
          />
          <circle cx="80" cy="9" r=".9" />
          <circle cx="84" cy="9" r=".9" />
          <circle cx="88" cy="9" r=".9" />
        </g>
      </g>
      <g className="robot-runner-target prompt-check-cube">
        <ellipse cx="130" cy="53" rx="15" ry="3" fill="#397CA9" opacity=".12" />
        <path
          d="M117 25 130 18l13 7v17l-13 8-13-8Z"
          fill="#D7F0FD"
          fillOpacity=".76"
          stroke="#4D92C2"
          strokeWidth="1"
          strokeLinejoin="round"
        />
        <path d="m117 25 13 8 13-8-13-7Z" fill="#C7E8FB" />
        <path d="M130 33v17l13-8V25Z" fill="#79B5DB" fillOpacity=".48" />
        <g stroke="#599BC7" strokeWidth=".73" strokeLinejoin="round">
          <path d="m117 25 13 8 13-8m-13 8v17M117 30l13 8 13-8M117 36l13 8 13-8M123.5 21.5l13 7.5v17M136.5 21.5l-13 7.5v17" />
          <path d="m128 33-8 11m18-14 3.4 11" opacity=".75" />
        </g>
        <path
          className="robot-runner-scan"
          d="m113 29 17 10 17-10"
          stroke="#20A4DC"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
        />
        <g
          className="robot-runner-sparkle"
          stroke="#288FCA"
          strokeWidth="1.1"
          strokeLinecap="round"
          fill="none"
        >
          <path d="M130 14h-5m5 0v-4M143 18h4v4M114 40v6h5M146 41v6h-5" />
        </g>
        <circle cx="147" cy="14" r="1.8" fill="#EF9D51" />
      </g>
      <g className="robot-runner-chase prompt-check-bot">
        <ellipse
          className="robot-runner-shadow"
          cx="49"
          cy="57"
          rx="20"
          ry="3"
          fill="#203C54"
          opacity=".16"
        />
        <g className="robot-runner-body">
          <g className="robot-runner-leg-a prompt-check-leg-a">
            <path
              d="M41 40 38 47 34 52"
              stroke="#385369"
              strokeWidth="6.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="m41 41-3 5"
              stroke="#A7BCCB"
              strokeWidth="3.7"
              strokeLinecap="round"
            />
            <circle
              cx="38"
              cy="47"
              r="3.3"
              fill="#36536B"
              stroke="#92A7B7"
              strokeWidth=".7"
            />
            <path
              d="M33 49 38 50 40 54 38 57H29L28 55Z"
              fill={paint("metal")}
              stroke="#26445D"
              strokeWidth="1"
            />
            <path
              d="M29 55h10"
              stroke="#63B4E5"
              strokeWidth="1.3"
              strokeLinecap="round"
            />
          </g>
          <g className="robot-runner-leg-b prompt-check-leg-b">
            <path
              d="M55 40 55 48 58 53"
              stroke="#32536B"
              strokeWidth="6.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M55 41v5"
              stroke="#D4E3EE"
              strokeWidth="4.4"
              strokeLinecap="round"
            />
            <circle
              cx="55"
              cy="48"
              r="3.4"
              fill="#315068"
              stroke="#91ADBD"
              strokeWidth="1"
            />
            <path
              d="M54 51 61 50l5 4-1 3H54l-1-2Z"
              fill={paint("shell")}
              stroke="#3C5C73"
              strokeWidth="1.1"
            />
            <path
              d="M54 55h11"
              stroke="#2184C7"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
          </g>
          <g className="robot-runner-arm-a">
            <path
              d="M34 29 27 35 22 32"
              stroke="#36536B"
              strokeWidth="5.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="m34 30-5 4"
              stroke="#A9BCCB"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <circle cx="27" cy="35" r="2.8" fill="#54788E" />
            <path
              d="M21 28.5 24.9 30 26 34l-3 2-4.4-1.8-.8-3Z"
              fill={paint("shell")}
              stroke="#405B71"
              strokeWidth=".9"
            />
          </g>
          <path d="M35 24h24l-1.5 5h-21Z" fill="#2C485C" />
          <path
            d="M33 29q0-3 3-3h20q5 0 6 5l-2 10q-1 5-6 5H40q-5 0-7-5Z"
            fill={paint("shell")}
            stroke="#385369"
            strokeWidth="1.1"
          />
          <path d="M37 31h20l-2 9H40Z" fill="#45647B" />
          <path d="M40 32h13q2 0 2 2l-.8 4H41Z" fill={paint("blue")} />
          <path
            d="M46 34h6m-6 2h4"
            stroke="#9FE8F6"
            strokeWidth=".8"
            strokeLinecap="round"
          />
          <path
            d="M38 43h17"
            stroke="#C1D2E0"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <g className="robot-runner-arm-b">
            <circle
              cx="60"
              cy="30"
              r="4.1"
              fill={paint("metal")}
              stroke="#426277"
              strokeWidth=".8"
            />
            <circle cx="60" cy="30" r="1.45" fill="#F1A24E" />
            <path
              d="m60 33 6 5 5-7"
              stroke="#3A596E"
              strokeWidth="5.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="m61 34 4 3"
              stroke="#D2E1EB"
              strokeWidth="3.1"
              strokeLinecap="round"
            />
            <circle
              cx="66"
              cy="38"
              r="2.8"
              fill="#496A80"
              stroke="#9DB6C4"
              strokeWidth=".7"
            />
            <path
              d="m71 28 4 1.4 1 3.6-2.4 2.5-4.4-1-.8-3.4Z"
              fill={paint("shell")}
              stroke="#405B71"
              strokeWidth=".95"
            />
            <path
              d="m72 29 1.5.5"
              stroke="#FDFEFF"
              strokeWidth="1"
              strokeLinecap="round"
            />
          </g>
          <g className="robot-runner-head">
            <path
              d="M30 10 38 5.5H55l8 5v15l-6 6H36l-6-6Z"
              fill={paint("shell")}
              stroke="#39566D"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <path d="M30 10 38 5.5H55l8 5H38Z" fill="#F5F9FD" />
            <path d="m30 10 8 0v21l-8-6Z" fill="#A3B6C6" />
            <path d="M38 10h25v15l-5 6H38Z" fill="#DEEBF3" />
            <rect
              x="39"
              y="13"
              width="22"
              height="13"
              rx="4"
              fill={paint("visor")}
              stroke="#314A60"
              strokeWidth=".85"
            />
            <path
              d="M42 14.6h14"
              stroke="#829CAD"
              strokeOpacity=".7"
              strokeWidth=".75"
              strokeLinecap="round"
            />
            <g className="robot-runner-eyes" fill="#84D8FA">
              <rect x="46" y="17" width="3.7" height="4" rx="1.7" />
              <rect x="55" y="17" width="3.7" height="4" rx="1.7" />
            </g>
            <path
              d="M51 25h4"
              stroke="#95D4EC"
              strokeWidth=".65"
              strokeLinecap="round"
            />
            <path d="M31 13h4.8v10H31Z" fill="#476A84" />
            <path
              d="M32 15h2.2M32 18h2.2M32 21h2.2"
              stroke="#C0DCF1"
              strokeWidth=".7"
            />
            <path
              d="M43 7.5h8"
              stroke="#4C98C6"
              strokeWidth="1.15"
              strokeLinecap="round"
            />
            <circle cx="62" cy="28.2" r="1.1" fill="#EAA24D" />
          </g>
        </g>
        <g
          className="robot-runner-dust"
          stroke="#90B0C8"
          strokeWidth="1.2"
          strokeLinecap="round"
        >
          <path d="M10 53h8m-2-4h5m1 7h4" />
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
