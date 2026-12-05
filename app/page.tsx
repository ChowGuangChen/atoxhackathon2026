import JoinForm from "./JoinForm";

const STEPS = [
  { icon: "📹", title: "Meet live", text: "Buyer and maker join one video call. No app to install, just share a link." },
  { icon: "🪑", title: "See it in 3D", text: "Upload a 3D file, or turn a few photos of the piece into a 3D model." },
  { icon: "🗣️", title: "Say or show the change", text: "“Make it walnut and a bit taller.” The AI updates the model for everyone." },
  { icon: "📄", title: "Agree and build", text: "Download the final 3D file and a one-page summary for the factory." },
];

export default function Home() {
  return (
    <main className="flex-1 bg-stone-100 text-stone-900">
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-6 py-12 md:grid-cols-2 md:py-20">
        <div>
          <p className="font-semibold uppercase tracking-wide text-amber-800">For furniture makers and their buyers</p>
          <h1 className="mt-3 text-4xl font-bold leading-tight md:text-5xl">Design furniture together, live, in 3D.</h1>
          <p className="mt-4 text-xl text-stone-700">
            Muar’s furniture makers sell to buyers all over the world. Instead of weeks of emails, photos and samples, agree on the
            design in one call: talk, point, and watch the piece change in front of you.
          </p>
        </div>
        <div className="flex justify-center">
          <JoinForm />
        </div>
      </section>

      <section className="bg-white">
        <div className="mx-auto max-w-6xl px-6 py-12">
          <h2 className="text-center text-3xl font-bold">How it works</h2>
          <ol className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="rounded-2xl bg-stone-50 p-6">
                <div className="text-4xl" aria-hidden>
                  {s.icon}
                </div>
                <h3 className="mt-3 text-xl font-semibold">
                  {i + 1}. {s.title}
                </h3>
                <p className="mt-2 text-lg text-stone-700">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-6 px-6 py-12 md:grid-cols-2">
        <div className="rounded-2xl bg-white p-6">
          <h3 className="text-2xl font-semibold">I’m the Client (buyer)</h3>
          <p className="mt-2 text-lg text-stone-700">
            See exactly what you’re ordering before it’s made. Ask for changes in your own words and keep a record of everything agreed.
          </p>
        </div>
        <div className="rounded-2xl bg-white p-6">
          <h3 className="text-2xl font-semibold">I’m the Maker (factory)</h3>
          <p className="mt-2 text-lg text-stone-700">
            Close orders faster with fewer samples and fewer mistakes. Get a clear 3D file and change list to send straight to production.
          </p>
        </div>
      </section>
    </main>
  );
}
