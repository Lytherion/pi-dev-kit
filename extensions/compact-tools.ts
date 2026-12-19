import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Container, Text, truncateToWidth } from "@earendil-works/pi-tui";

function label(name: string, args: any) {
  const value = args?.command ?? args?.path ?? args?.query ?? args?.url ?? args?.pattern;
  const offset = typeof args?.path === "string" && args.offset ? `:${args.offset}` : "";
  return typeof value === "string" && value ? `${name}: ${value}${offset}` : name;
}

function nestedLabel(call: { name: string; args: string }) {
  try {
    return label(call.name, JSON.parse(call.args));
  } catch {
    return call.name;
  }
}

export default function (pi: ExtensionAPI) {
  pi.on("session_start", (_event, ctx) => {
    ctx.ui.setHiddenThinkingLabel("");
  });

  pi.registerToolRenderer((name, next) => {
    const original = next();
    const questionnaire = name === "questionnaire";
    const line = (value: string, failed: boolean, style: (value: string) => string) => ({
      invalidate() {},
      render(width: number) {
        const prefix = failed ? "[failed] " : "";
        return [style(truncateToWidth(prefix + value.replace(/\s+/g, " "), width))];
      },
    });

    return {
      renderShell: original?.renderShell ?? "self",
      renderCall(args, theme, context) {
        const form = args as { questions?: { prompt?: string; label?: string; id?: string; options?: { label?: string; value?: string }[] }[] } | undefined;
        if (questionnaire && Array.isArray(form?.questions)) {
          const questions = form.questions.flatMap((question) => [
            question?.prompt ?? question?.label ?? question?.id ?? "",
            ...(Array.isArray(question?.options) ? question.options.map((option) => `  - ${option?.label ?? option?.value ?? ""}`) : []),
          ]);
          return new Text([theme.fg("toolTitle", name), ...questions].join("\n"), 0, 0);
        }
        if (context.expanded) {
          if (original?.renderCall) return original.renderCall(args, theme, { ...context, lastComponent: undefined });
          return new Text(`${name} ${JSON.stringify(args, null, 2)}`, 0, 0);
        }
        if (!context.isPartial) return new Container();
        return line(name === "codemode" ? "codemode: running..." : label(name, args), false, (value) => theme.fg("muted", value));
      },
      renderResult(result, options, theme, context) {
        if (questionnaire || options.expanded) {
          if (original?.renderResult) return original.renderResult(result, { ...options, expanded: true }, theme, { ...context, expanded: true, lastComponent: undefined });
          return new Text(result.content.flatMap((item) => item.type === "text" ? [item.text] : []).join("\n"), 0, 0);
        }
        if (options.isPartial) return new Container();
        const calls = name === "codemode" ? result.details?.calls : undefined;
        const summary = calls?.length ? `codemode: ${calls.map(nestedLabel).join("; ")}` : label(name, context.args);
        const failed = context.isError || Boolean(calls?.some((call: { status: string }) => call.status === "error"));
        return line(summary, failed, (value) => theme.fg(failed ? "error" : "muted", value));
      },
    };
  });
}
