import type { ReactNode } from "react";
import {
  AudioLines, Check, Clock, DoorClosed, Hand, Headphones, Keyboard, Laptop, LifeBuoy, Lightbulb,
  Mic, MicOff, RefreshCw, Volume2, Wifi, X,
} from "lucide-react";

export type GuideAudience = "medicine" | "school";

/**
 * How to set up for an interview with Clara and get the most out of it: a quiet room, how she
 * listens, speaking without long pauses, push to talk, how the interview ends and what to do if
 * something goes wrong. Shared by the /interview-guide page and the panel inside the interview.
 * Every instruction describes controls that exist in the interview room.
 */
export function InterviewGuide({ audience, compact = false }: { audience: GuideAudience; compact?: boolean }) {
  const medicine = audience === "medicine";
  return (
    <div className={compact ? "space-y-8" : "space-y-12"}>
      <Section icon={<DoorClosed className="h-5 w-5" aria-hidden />} title="Before you press Start" lead={medicine ? "Five minutes of setting up makes the biggest difference to how well Clara hears you." : "A few minutes of setting up makes the biggest difference to how well Clara hears you. A grown-up can help with this part."}>
        <ul className="grid gap-3 sm:grid-cols-2">
          <Tip icon={<DoorClosed className="h-4 w-4" aria-hidden />} title="Find a quiet room and close the door">
            Turn off the TV, music and notifications, and ask anyone nearby not to talk. Clara hears everything your microphone hears, so other voices can be mistaken for your answer.
          </Tip>
          <Tip icon={<Headphones className="h-4 w-4" aria-hidden />} title="Wear headphones if you have them">
            Wired headphones work best. Without them, Clara's voice can come out of your speakers and back into your microphone, so she hears herself.
          </Tip>
          <Tip icon={<Laptop className="h-4 w-4" aria-hidden />} title="Use a laptop or computer if you can">
            Use an up-to-date Chrome, Edge or Safari. Close Zoom, Teams and any other tab or app that uses your microphone. Plug in your charger.
          </Tip>
          <Tip icon={<Mic className="h-4 w-4" aria-hidden />} title="Check your microphone first">
            Use the microphone check on the interview page before you connect. The meter should move as you speak. Allow microphone access when your browser asks.
          </Tip>
          <Tip icon={<Wifi className="h-4 w-4" aria-hidden />} title="Get a steady connection">
            Sit close to your Wi-Fi router and pause big downloads or video on other devices. The bars next to the title show your connection during the interview.
          </Tip>
          <Tip icon={<Lightbulb className="h-4 w-4" aria-hidden />} title="Sit comfortably, about an arm's length away">
            Face the screen with your microphone in front of you, not to the side. Keep a glass of water nearby.
          </Tip>
        </ul>
      </Section>

      <Section icon={<AudioLines className="h-5 w-5" aria-hidden />} title="How Clara listens" lead="Clara is an AI interviewer. She works out that you've finished when you stop talking, so the way you pause matters.">
        <div className="grid gap-3 sm:grid-cols-2">
          <DoList kind="do" items={[
            "Say your whole answer in one go, in full sentences.",
            "Need a moment? Say so out loud: \"Let me think about that for a second\", then carry on.",
            "Speak at your normal pace and volume, facing the microphone.",
            medicine ? "If she replies before you've finished, say \"Sorry, I hadn't finished\" and carry on." : "If she replies before you've finished, say \"I hadn't finished\" and carry on.",
          ]} />
          <DoList kind="avoid" items={[
            "Long silences in the middle of an answer. Clara may think you've finished.",
            "Talking while Clara is speaking. Let her finish, then answer.",
            "Saying \"um\" or \"okay\" over her while she talks. She ignores short words like these, but full sentences interrupt her.",
            "Moving away from the microphone or covering it.",
          ]} />
        </div>
        <Note icon={<MicOff className="h-4 w-4" aria-hidden />}>
          <strong>The first few seconds:</strong> your microphone stays closed while Clara introduces herself, so nothing can interrupt her. You'll see <em>Clara is introducing herself</em> on the video. It opens by itself as soon as she finishes. Then it's your turn.
        </Note>
      </Section>

      <Section icon={<Hand className="h-5 w-5" aria-hidden />} title="Push to talk: best for busy rooms or long pauses" lead="If you can't find a quiet room, or you like to pause and think in the middle of an answer, push to talk puts you in control of when Clara listens.">
        <ol className="space-y-3">
          <Step n={1}>Select <strong>Push to talk</strong> in the bar above the video.</Step>
          <Step n={2}>When it's your turn, press and hold <strong>Hold to speak</strong> on the video, or hold the <strong>T</strong> key on a keyboard.</Step>
          <Step n={3}>Speak while you hold it. Clara hears nothing else, so room noise can't get in.</Step>
          <Step n={4}>Let go when you've finished your whole answer. Clara only replies after you let go, so you can pause for as long as you need while holding it.</Step>
        </ol>
        <p className="text-sm text-muted-foreground">Your choice is remembered on this device next time.</p>
      </Section>

      <Section icon={<Keyboard className="h-5 w-5" aria-hidden />} title="Other controls in the interview room">
        <ul className="grid gap-3 sm:grid-cols-2">
          <Tip icon={<MicOff className="h-4 w-4" aria-hidden />} title="Microphone on or off">
            While your microphone is off, Clara can't hear anything you say, and a message on the video reminds you. Turn it back on to answer.
          </Tip>
          <Tip icon={<Keyboard className="h-4 w-4" aria-hidden />} title="Type answers">
            Prefer to type, or your microphone isn't working? Type answers and press Enter. Your microphone is switched off while you type.
          </Tip>
          <Tip icon={<Volume2 className="h-4 w-4" aria-hidden />} title="Repeat last response">
            Hear Clara's last line again. You can also just ask her to repeat the question.
          </Tip>
          <Tip icon={<AudioLines className="h-4 w-4" aria-hidden />} title="Voice only and Hide transcript">
            Voice only hides Clara's video but keeps her voice. Hide transcript goes full screen without the written conversation, like a real interview room.
          </Tip>
        </ul>
      </Section>

      <Section icon={<Clock className="h-5 w-5" aria-hidden />} title={medicine ? "Timing, and how the interview ends" : "How the interview ends"}>
        {medicine ? (
          <ul className="space-y-2 text-base leading-relaxed">
            <Bullet>Each station starts with <strong>reading time</strong> (usually one minute). Read the brief on screen. Select <strong>I'm ready</strong> to start answering early.</Bullet>
            <Bullet>Then you have <strong>five minutes</strong> to talk it through with Clara. She asks follow-up questions, and an alert marks the final minute (with a sound, unless you turn timer sounds off).</Bullet>
            <Bullet>When the clock reaches zero, the station ends, even mid-sentence, just like a real MMI. Running out of time won't count against you.</Bullet>
            <Bullet>After the last station Clara says the interview is finished, and a message explains why it ended: time ran out, all the stations are done, or you asked to stop.</Bullet>
            <Bullet>Select <strong>End interview</strong> any time to finish early. You still get feedback on what you said — a station you end early or skip just can't earn marks for itself, so your score is capped to reflect it, with a note explaining why.</Bullet>
          </ul>
        ) : (
          <ul className="space-y-2 text-base leading-relaxed">
            <Bullet>Clara starts with some questions about you, then moves on to questions where she wants to hear how you think. Think out loud. There are no trick answers.</Bullet>
            <Bullet>When she has asked her last question she says the interview is over, and a message explains why it ended.</Bullet>
            <Bullet>Press <strong>End interview</strong> any time to finish early. You still get feedback on what you said — a question you end early or skip just can't earn marks for itself, so your score is capped to reflect it, with a note explaining why.</Bullet>
          </ul>
        )}
        <Note icon={<RefreshCw className="h-4 w-4" aria-hidden />}>
          {medicine ? (
            <><strong>Credits are safe.</strong> If the call doesn't connect, or the interview ends within its first 15 seconds (for example something goes wrong straight away and you end it), your credits are returned automatically.</>
          ) : (
            <><strong>Credits are safe.</strong> If the call doesn't connect, press Start again on the same page: you won't be charged again. If the interview ends within its first 15 seconds, the credits are returned automatically.</>
          )}
        </Note>
      </Section>

      <Section icon={<LifeBuoy className="h-5 w-5" aria-hidden />} title="If something goes wrong">
        <div className="space-y-2">
          <Fix q="Clara can't hear me">
            Check that the microphone button under the video says <em>Microphone On</em> and that your headset isn't muted. In your browser, select the icon next to the web address and make sure the right microphone is chosen and allowed. Close other apps that use the microphone. You can always type your answers instead.
          </Fix>
          <Fix q="Clara answers her own words or repeats herself">
            Her voice is reaching your microphone through your speakers. Put on headphones or turn your speakers down.
          </Fix>
          <Fix q="Clara keeps cutting me off">
            She's hearing a pause and thinks you've finished. Say "let me think" instead of going quiet, or turn on push to talk so she waits until you let go.
          </Fix>
          <Fix q="Clara replied twice, or answered something I didn't say">
            Usually background noise or a second voice in the room. Move somewhere quieter, or use push to talk. If she misunderstood you, just correct her: "Sorry, that's not what I meant."
          </Fix>
          <Fix q="The call dropped or the page closed">
            Your answers so far are saved. Open your dashboard within 15 minutes and choose <strong>Rejoin interview</strong>. Clara recaps where you were and carries on.
          </Fix>
          <Fix q="I don't know why my interview ended">
            A message explains when it ends. The usual reasons are that the clock ran out, all the {medicine ? "stations" : "questions"} were done, or someone asked to stop. If the call ended without one, it lost its connection, so rejoin from your dashboard.
          </Fix>
        </div>
      </Section>
    </div>
  );
}

function Section({ icon, title, lead, children }: { icon: ReactNode; title: string; lead?: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">{icon}</span>
        <div>
          <h2 className="text-xl font-semibold leading-snug">{title}</h2>
          {lead && <p className="mt-1 leading-relaxed text-muted-foreground">{lead}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function Tip({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className="list-none rounded-2xl border bg-card p-4 text-card-foreground">
      <p className="mb-1 flex items-center gap-2 font-semibold"><span className="text-primary">{icon}</span>{title}</p>
      <p className="text-sm leading-relaxed text-muted-foreground">{children}</p>
    </li>
  );
}

function DoList({ kind, items }: { kind: "do" | "avoid"; items: string[] }) {
  const Icon = kind === "do" ? Check : X;
  return (
    <div className="rounded-2xl border bg-card p-4 text-card-foreground">
      <p className="mb-3 font-semibold">{kind === "do" ? "Do" : "Avoid"}</p>
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={item} className="flex gap-2 text-sm leading-relaxed">
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${kind === "do" ? "text-primary" : "text-muted-foreground"}`} aria-label={kind === "do" ? "Do" : "Avoid"} />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground" aria-hidden>{n}</span>
      <p className="pt-0.5 leading-relaxed">{children}</p>
    </li>
  );
}

function Bullet({ children }: { children: ReactNode }) {
  return <li className="flex gap-2"><span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden /><span>{children}</span></li>;
}

function Note({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex gap-3 rounded-2xl border border-primary/40 bg-primary/5 p-4 text-sm leading-relaxed">
      <span className="mt-0.5 shrink-0 text-primary">{icon}</span>
      <p>{children}</p>
    </div>
  );
}

function Fix({ q, children }: { q: string; children: ReactNode }) {
  return (
    <details className="group rounded-2xl border bg-card p-4 text-card-foreground">
      <summary className="cursor-pointer list-none font-semibold marker:hidden">
        <span className="flex items-center justify-between gap-3">{q}<span className="text-primary transition-transform group-open:rotate-45" aria-hidden>+</span></span>
      </summary>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{children}</p>
    </details>
  );
}
