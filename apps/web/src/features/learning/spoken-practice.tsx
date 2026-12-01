"use client";

import type { LanguageLesson } from "@tig/contracts";
import { useEffect, useRef, useState } from "react";
import { buttonClass, linkClass, Notice } from "@/components/account-ui";

export function SpokenPractice({ exercise, locale, saved, saving, onComplete }: {
  exercise: Extract<LanguageLesson, { skill: "speaking" }>;
  locale: string;
  saved: boolean;
  saving: boolean;
  onComplete: () => void;
}) {
  const mounted = useRef(false);
  const recorder = useRef<MediaRecorder | undefined>(undefined);
  const audioUrl = useRef<string | undefined>(undefined);
  const utterance = useRef<SpeechSynthesisUtterance | undefined>(undefined);
  const recordingTimer = useRef<number | undefined>(undefined);
  const [audio, setAudio] = useState<string>();
  const [recording, setRecording] = useState<"idle" | "starting" | "active" | "stopping">("idle");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      recorder.current?.stream.getTracks().forEach((track) => track.stop());
      window.clearTimeout(recordingTimer.current);
      if (audioUrl.current) URL.revokeObjectURL(audioUrl.current);
      if (utterance.current) window.speechSynthesis.cancel();
    };
  }, []);

  function playModel() {
    setNotice("");
    const engine = window.speechSynthesis;
    const voices = engine?.getVoices().filter((voice) => voice.localService) ?? [];
    const language = locale.split("-")[0].toLowerCase();
    const voice = voices.find((item) => item.lang.toLowerCase() === locale.toLowerCase())
      ?? voices.find((item) => item.lang.toLowerCase().split("-")[0] === language);
    if (!engine || !voice) {
      setNotice("A local voice for this language is unavailable. Read the model phrase aloud.");
      return;
    }
    engine.cancel();
    const phrase = new SpeechSynthesisUtterance(exercise.modelPhrase);
    phrase.lang = voice.lang;
    phrase.voice = voice;
    phrase.rate = 0.85;
    phrase.onerror = (event) => {
      if (mounted.current && event.error !== "canceled" && event.error !== "interrupted") {
        setNotice("The model phrase could not play. Read it aloud to continue.");
      }
    };
    utterance.current = phrase;
    engine.speak(phrase);
  }

  async function record() {
    setNotice("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder !== "function") {
      setNotice("Microphone recording is unavailable in this browser. You can still practise aloud.");
      return;
    }
    setRecording("starting");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const active = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.current = active;
      active.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
      active.onstop = () => {
        window.clearTimeout(recordingTimer.current);
        active.stream.getTracks().forEach((track) => track.stop());
        recorder.current = undefined;
        if (!mounted.current) return;
        if (chunks.length) {
          if (audioUrl.current) URL.revokeObjectURL(audioUrl.current);
          audioUrl.current = URL.createObjectURL(new Blob(chunks, { type: active.mimeType }));
          setAudio(audioUrl.current);
        }
        setRecording("idle");
      };
      active.onerror = () => {
        active.stream.getTracks().forEach((track) => track.stop());
        if (mounted.current) setNotice("Microphone recording was interrupted. Try again or practise aloud.");
      };
      active.start();
      recordingTimer.current = window.setTimeout(() => {
        if (active.state === "recording") active.stop();
      }, 60_000);
      setRecording("active");
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      recorder.current = undefined;
      if (!mounted.current) return;
      setRecording("idle");
      setNotice("Microphone recording could not start. You can still practise aloud.");
    }
  }

  function stop() {
    if (recorder.current?.state === "recording") {
      setRecording("stopping");
      recorder.current.stop();
    }
  }

  return (
    <section className="space-y-3 rounded-lg border border-slate-200 p-4" aria-label="Spoken practice">
      <h3 className="font-semibold">Spoken practice</h3>
      <p className="whitespace-pre-wrap break-words">{exercise.prompt}</p>
      <p className="whitespace-pre-wrap break-words font-medium" lang={locale}>{exercise.modelPhrase}</p>
      {notice && <Notice message={notice} />}
      <div className="flex flex-wrap gap-4">
        <button type="button" className={linkClass} disabled={recording !== "idle"} onClick={playModel}>Play model phrase</button>
        {recording === "active" ? (
          <button type="button" className={linkClass} onClick={stop}>Stop recording</button>
        ) : (
          <button type="button" className={linkClass} disabled={recording !== "idle"} onClick={() => void record()}>
            {recording === "starting" ? "Opening microphone…" : recording === "stopping" ? "Finishing recording…" : "Record your practice"}
          </button>
        )}
      </div>
      <p className="text-sm text-slate-600">Record up to one minute and replay it in this tab. Only practice completion is saved to your account.</p>
      {audio && <audio className="max-w-full" controls preload="metadata" src={audio} aria-label="Your spoken practice recording" />}
      {saved ? <p role="status">Spoken practice completed</p> : (
        <button type="button" className={buttonClass} disabled={saving || recording !== "idle"} onClick={onComplete}>
          Mark spoken practice complete
        </button>
      )}
    </section>
  );
}
