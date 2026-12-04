import JoinForm from "./JoinForm";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-8 bg-stone-100 p-6 text-stone-900">
      <div className="text-center">
        <h1 className="text-4xl font-bold">Design Room</h1>
        <p className="mt-2 text-lg text-stone-600">Meet your furniture maker live and shape your piece together in 3D.</p>
      </div>
      <JoinForm />
    </main>
  );
}
