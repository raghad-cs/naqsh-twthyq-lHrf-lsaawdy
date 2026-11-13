import type { NaqshDraftFields } from "@workspace/db";
import {
  AssistantResponseError,
  assistantResponseFormat,
  buildAssistantMessages,
  mergeAssistantFields,
  parseAssistantCompletion,
  selectAssistantQuestion,
} from "./naqsh-assistant";

type Completion = Parameters<typeof parseAssistantCompletion>[0] & {
  usage?: { completion_tokens?: number } | null;
};
type TurnInput = Parameters<typeof buildAssistantMessages>[0];
type Diagnostic = {
  stage: "received" | "validated";
  finishReason?: string | null;
  completionTokens?: number;
  extractedFieldKeys?: string[];
  changedFieldKeys?: string[];
};

export class AssistantDraftConflictError extends Error {}

// The production route and offline integration tests share this coordinator.
// Provider transport and persistence are injected; there is no local AI fallback.
export async function runAssistantTurn(
  input: TurnInput,
  dependencies: {
    complete: (request: {
      messages: ReturnType<typeof buildAssistantMessages>;
      response_format: typeof assistantResponseFormat;
    }) => Promise<Completion>;
    saveFields: (fields: NaqshDraftFields) => Promise<NaqshDraftFields | null>;
    onDiagnostic?: (event: Diagnostic) => void;
  },
) {
  const completion = await dependencies.complete({
    messages: buildAssistantMessages(input),
    response_format: assistantResponseFormat,
  });
  dependencies.onDiagnostic?.({
    stage: "received",
    finishReason: completion.choices[0]?.finish_reason,
    completionTokens: completion.usage?.completion_tokens,
  });
  const output = parseAssistantCompletion(completion);
  const fields = mergeAssistantFields(input.currentFields, output.fields, input.regions);
  const extractedFieldKeys = Object.keys(output.fields).filter(
    (key) => output.fields[key as keyof typeof output.fields] !== null,
  );
  const changedFieldKeys = (Object.keys(fields) as Array<keyof NaqshDraftFields>)
    .filter((key) => fields[key] !== input.currentFields[key]);

  // A successful HTTP/model response is not a successful initial extraction.
  // Otherwise all-null output silently turns back into "what is the craft?".
  if (input.firstQuestion && !extractedFieldKeys.some(
    (key) => changedFieldKeys.includes(key as keyof NaqshDraftFields),
  )) {
    throw new AssistantResponseError("no_extracted_fields");
  }
  dependencies.onDiagnostic?.({
    stage: "validated", extractedFieldKeys, changedFieldKeys,
  });

  // Preserve the expected values even if a persistence adapter mutates its input.
  const expected = { ...fields };
  const saved = await dependencies.saveFields({ ...fields });
  if (!saved) throw new AssistantDraftConflictError();
  if ((Object.keys(expected) as Array<keyof NaqshDraftFields>).some(
    (key) => saved[key] !== expected[key],
  )) {
    throw new AssistantResponseError("persistence_mismatch");
  }
  return {
    fields: saved,
    ...selectAssistantQuestion(saved, output),
  };
}
