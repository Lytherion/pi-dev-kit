function executable(word: string | undefined): string {
  return (word?.split(/[\\/]/).pop() ?? "").toLowerCase().replace(/\.(?:exe|com)$/, "");
}

function dangerousCommand(words: string[]): boolean {
  let index = 0;
  while (index < words.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(words[index]) ||
    /^(?:!|if|then|elif|else|while|until|do|time|command|exec|env|--)$/.test(words[index]))) index++;
  const name = executable(words[index]);
  const args = words.slice(index + 1);
  if (/^(?:format|format-volume|diskpart|mkfs(?:\..+)?)$/.test(name)) return true;
  if (name === "rm" || name === "rmdir" || name === "rd") {
    const end = args.indexOf("--");
    const flags = end < 0 ? args : args.slice(0, end);
    const recursive = flags.some((arg) => arg === "--recursive" || /^-[A-Za-z]*[rR][A-Za-z]*$/.test(arg));
    const force = flags.some((arg) => arg === "--force" || /^-[A-Za-z]*f[A-Za-z]*$/.test(arg));
    const nativeFlags = flags.map((arg) => arg.toLowerCase());
    return name === "rm" ? recursive && force : nativeFlags.includes("/s") && nativeFlags.includes("/q");
  }
  if (name !== "git") return false;
  // Skip Git's global options before looking at the subcommand.
  let start = 0;
  while (args[start]?.startsWith("-")) {
    start += /^(?:-C|-c|--git-dir|--work-tree|--namespace|--config-env|--super-prefix)$/.test(args[start]) ? 2 : 1;
  }
  const subcommand = args[start];
  const flags = args.slice(start + 1);
  const end = flags.indexOf("--");
  const options = end < 0 ? flags : flags.slice(0, end);
  if (subcommand === "reset") return options.includes("--hard");
  const force = options.some((arg) => arg === "--force" || /^-[A-Za-z]*f[A-Za-z]*$/.test(arg));
  if (subcommand === "clean") return force;
  return subcommand === "push" && (force || options.some((arg) => /^--force-with-lease(?:=|$)/.test(arg)) ||
    flags.some((arg) => arg.startsWith("+") && arg.length > 1));
}

/** An accidental-operation check for explicit commands, not a shell parser or a sandbox. */
export function isRiskyWindowsBash(command: string): boolean {
  const words: string[] = [];
  const tokens = /#[^\r\n]*|[;&|()\r\n]|(?:'[^']*'|"(?:\\.|[^"\\])*"|\\[^\r\n]|[^\s;&|()<>"'\\])+/g;
  for (const [token] of command.replace(/\\\r?\n/g, "").matchAll(tokens)) {
    if (token.startsWith("#")) continue;
    if (/^[;&|()\r\n]$/.test(token)) {
      if (dangerousCommand(words)) return true;
      words.length = 0;
    } else {
      words.push(token.replace(/'([^']*)'|"((?:\\.|[^"\\])*)"|\\([ \t'"])/g,
        (_match, single, double, escaped) => single ?? double ?? escaped));
    }
  }
  return dangerousCommand(words);
}
