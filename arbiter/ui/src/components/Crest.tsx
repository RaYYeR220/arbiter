import { crestStyle } from "../lib/fixtures";

export function Crest({ code, colors, sm }: { code: string; colors: [string, string]; sm?: boolean }) {
  return (
    <span className={"crest" + (sm ? " sm" : "")} style={crestStyle(colors)}>
      {code}
    </span>
  );
}
