"use client";
import { FormEvent, useState, type ReactNode } from "react";
import Image from "next/image";
import { useI18n } from "@/components/LocaleProvider";
import type { PollQuestion } from "@/modules/announcements/polls";
import { Button } from "@/components/ui/Button";
import { useFieldError } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";

/** A question shows an unanswered required choice like any field. */
function QuestionFieldset({ children }: { children: ReactNode }) {
  const { error, errorId, captureProps } = useFieldError();
  return (
    <fieldset className="poll-form-question" {...captureProps}>
      {children}
      {error && (
        <FormError id={errorId} role={undefined}>
          {error}
        </FormError>
      )}
    </fieldset>
  );
}

export function AnnouncementPoll({
  poll,
}: {
  poll: {
    id: number;
    title: string;
    description: string;
    questions: PollQuestion[];
    answers: Record<string, string | string[]>;
    responseCount: number;
  };
}) {
  const { t } = useI18n();
  const [answers, setAnswers] = useState(poll.answers);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(Boolean(Object.keys(poll.answers).length));
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const response = await fetch("/api/announcements/poll", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pollId: poll.id, answers }),
    });
    setBusy(false);
    if (response.ok) setSaved(true);
  }
  function toggle(questionId: string, optionId: string) {
    const existing = Array.isArray(answers[questionId])
      ? (answers[questionId] as string[])
      : [];
    setAnswers({
      ...answers,
      [questionId]: existing.includes(optionId)
        ? existing.filter((id) => id !== optionId)
        : [...existing, optionId],
    });
  }
  return (
    <form className="announcement-poll questionnaire" onSubmit={submit}>
      <p className="eyebrow">{t("Questionnaire")}</p>
      <h2>{poll.title}</h2>
      {poll.description && <p>{poll.description}</p>}
      {poll.questions.map((question, index) => (
        <QuestionFieldset key={question.id}>
          <legend>
            <span>{index + 1}</span>
            <strong>{question.title}</strong>
            {question.required && <em>*</em>}
          </legend>
          {question.description && <p>{question.description}</p>}
          {question.type === "text" ? (
            <textarea
              required={question.required}
              value={(answers[question.id] as string) ?? ""}
              onChange={(event) =>
                setAnswers({ ...answers, [question.id]: event.target.value })
              }
            />
          ) : (
            <div className="poll-answer-grid">
              {question.options.map((option) => {
                const selected =
                  question.type === "multiple"
                    ? (
                        (answers[question.id] as string[] | undefined) ?? []
                      ).includes(option.id)
                    : answers[question.id] === option.id;
                return (
                  <label className={selected ? "selected" : ""} key={option.id}>
                    {option.imageUrl && (
                      <Image
                        src={option.imageUrl}
                        alt=""
                        width={320}
                        height={160}
                        unoptimized
                      />
                    )}
                    <input
                      type={question.type === "multiple" ? "checkbox" : "radio"}
                      name={question.id}
                      required={question.required && question.type === "single"}
                      checked={selected}
                      onChange={() =>
                        question.type === "multiple"
                          ? toggle(question.id, option.id)
                          : setAnswers({ ...answers, [question.id]: option.id })
                      }
                    />
                    <span>
                      <strong>{option.title}</strong>
                      {option.description && (
                        <small>{option.description}</small>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </QuestionFieldset>
      ))}
      <Button variant="primary" disabled={busy}>
        {busy
          ? t("Saving…")
          : saved
            ? t("Update response")
            : t("Submit response")}
      </Button>
      <small>
        {poll.responseCount} {t("responses")}
      </small>
    </form>
  );
}
