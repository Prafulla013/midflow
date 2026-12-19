export const metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <article className="mx-auto max-w-2xl space-y-5 px-4 py-16 text-lg leading-relaxed text-ink-800 sm:px-6">
      <h1 className="display text-5xl text-ink-900 sm:text-6xl">Privacy</h1>
      <p>Most tools process files directly in your browser. Those files are never uploaded to our servers.</p>
      <p>
        Translation, transcription and text to speech run small AI models inside your browser. The model files are downloaded from a public model host the first time you use them and are then kept in your browser. Your document, audio and text are not sent anywhere for these tools.
      </p>
      <p>The YouTube transcript tool sends the video link to our server so it can fetch the captions. Nothing else you open on this site is sent to our server.</p>
      <p>This site shows ads through Google AdSense. Google and its partners may use cookies to serve and measure ads. You can manage ad personalization in your Google account settings.</p>
    </article>
  );
}
