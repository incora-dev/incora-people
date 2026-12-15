"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import type { PollQuestion } from "@/modules/announcements/polls";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Field } from "@/components/ui/Field";
import { FileField } from "@/components/ui/FileField";

const id = () => crypto.randomUUID();
const emptyOption = () => ({
  id: id(),
  title: "",
  description: "",
  imageUrl: "",
});
const emptyQuestion = (): PollQuestion => ({
  id: id(),
  title: "",
  description: "",
  type: "single",
  required: true,
  options: [emptyOption(), emptyOption()],
});

export function PollBuilder({
  initialQuestions = [],
  startWithQuestion = false,
  onQuestionCountChange,
}: {
  initialQuestions?: PollQuestion[];
  /** Quick poll: open with one empty question, no header, "Add question" below. */
  startWithQuestion?: boolean;
  /** Called with the number of questions on mount and on every change. */
  onQuestionCountChange?: (count: number) => void;
}) {
  const { t } = useI18n();
  const [questions, setQuestions] = useState<PollQuestion[]>(() =>
    initialQuestions.length || !startWithQuestion
      ? initialQuestions
      : [emptyQuestion()],
  );
  useEffect(() => {
    onQuestionCountChange?.(questions.length);
  }, [questions.length, onQuestionCountChange]);
  const addQuestion = (
    <Button
      variant="ghost"
      type="button"
      onClick={() => setQuestions((items) => [...items, emptyQuestion()])}
    >
      <Plus size={15} /> {t("Add question")}
    </Button>
  );
  function updateQuestion(index: number, patch: Partial<PollQuestion>) {
    setQuestions((items) =>
      items.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
  }
  return (
    <section
      className={
        // Quick poll: no outer box, the question cards are grey instead.
        startWithQuestion
          ? "poll-builder border-0! bg-transparent! p-0!"
          : "poll-builder"
      }
    >
      <input
        type="hidden"
        name="pollQuestions"
        value={JSON.stringify(questions)}
      />
      {!startWithQuestion && (
        <header>
          <div>
            <strong>{t("Questionnaire")}</strong>
          </div>
          {addQuestion}
        </header>
      )}
      {questions.map((question, questionIndex) => (
        <article
          className={
            startWithQuestion
              ? "poll-question-editor bg-[#fafaf8]!"
              : "poll-question-editor"
          }
          key={question.id}
        >
          <div className="poll-question-heading">
            <strong>
              {t("Question")} {questionIndex + 1}
            </strong>
            {/* A quick poll is nothing but questions: keep at least one. */}
            {!(startWithQuestion && questions.length === 1) && (
              <Button
                type="button"
                variant="icon"
                onClick={() =>
                  setQuestions((items) =>
                    items.filter((_, i) => i !== questionIndex),
                  )
                }
                aria-label={t("Remove question")}
              >
                <Trash2 size={16} />
              </Button>
            )}
          </div>
          <Field label={t("Question title")}>
            <input
              value={question.title}
              onChange={(event) =>
                updateQuestion(questionIndex, { title: event.target.value })
              }
              required
              // The first question titles a quick poll (title needs 2+ chars).
              minLength={
                startWithQuestion && questionIndex === 0 ? 2 : undefined
              }
            />
          </Field>
          <Field label={t("Question description")}>
            <input
              value={question.description}
              onChange={(event) =>
                updateQuestion(questionIndex, {
                  description: event.target.value,
                })
              }
            />
          </Field>
          <div className="poll-question-settings items-end!">
            <Field label={t("Answer type")}>
              <select
                value={question.type}
                onChange={(event) =>
                  updateQuestion(questionIndex, {
                    type: event.target.value as PollQuestion["type"],
                  })
                }
              >
                <option value="single">{t("Single choice")}</option>
                <option value="multiple">{t("Multiple choice")}</option>
                <option value="text">{t("Text answer")}</option>
              </select>
            </Field>
            <Checkbox
              checked={question.required}
              onChange={(event) =>
                updateQuestion(questionIndex, {
                  required: event.target.checked,
                })
              }
            >
              {t("Required")}
            </Checkbox>
          </div>
          {question.type !== "text" && (
            <div className="poll-options-editor">
              {question.options.map((option, optionIndex) => (
                <div className="poll-option-editor" key={option.id}>
                  <Field label={t("Option title")}>
                    <input
                      value={option.title}
                      onChange={(event) =>
                        updateQuestion(questionIndex, {
                          options: question.options.map((item, i) =>
                            i === optionIndex
                              ? { ...item, title: event.target.value }
                              : item,
                          ),
                        })
                      }
                      required
                    />
                  </Field>
                  <Field label={t("Option description")}>
                    <input
                      value={option.description}
                      onChange={(event) =>
                        updateQuestion(questionIndex, {
                          options: question.options.map((item, i) =>
                            i === optionIndex
                              ? { ...item, description: event.target.value }
                              : item,
                          ),
                        })
                      }
                    />
                  </Field>
                  <div className="poll-option-image-fields">
                    <Field label={t("Image URL")}>
                      <input
                        value={option.imageUrl}
                        onChange={(event) =>
                          updateQuestion(questionIndex, {
                            options: question.options.map((item, i) =>
                              i === optionIndex
                                ? { ...item, imageUrl: event.target.value }
                                : item,
                            ),
                          })
                        }
                        type="url"
                      />
                    </Field>
                    <FileField
                      name={`pollOptionImage:${question.id}:${option.id}`}
                      label={t("Or upload an image")}
                      accept=".jpg,.jpeg,.png,.webp"
                    />
                    {option.imageUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        className="poll-option-image-preview"
                        src={option.imageUrl}
                        alt={option.title || t("Option image")}
                      />
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="icon"
                    disabled={question.options.length <= 2}
                    onClick={() =>
                      updateQuestion(questionIndex, {
                        options: question.options.filter(
                          (_, i) => i !== optionIndex,
                        ),
                      })
                    }
                  >
                    <Trash2 size={15} />
                  </Button>
                </div>
              ))}
              <Button
                variant="ghost"
                type="button"
                onClick={() =>
                  updateQuestion(questionIndex, {
                    options: [...question.options, emptyOption()],
                  })
                }
              >
                <Plus size={15} /> {t("Add option")}
              </Button>
            </div>
          )}
        </article>
      ))}
      {startWithQuestion && addQuestion}
      {questions.length === 0 && !startWithQuestion && (
        <button
          className="poll-builder-empty"
          type="button"
          onClick={() => setQuestions([emptyQuestion()])}
        >
          <Plus size={18} /> {t("Add questionnaire to announcement")}
        </button>
      )}
    </section>
  );
}
