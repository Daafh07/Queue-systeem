import Link from "next/link";

export default function Home() {
  return (
    <main className="container home-landing">
      <section className="hero home-hero">
        <span className="pill">Queue System</span>
        <h1>Een simpele digitale wachtrij voor docent en student.</h1>
        <p>
          Open een queue voor je les, laat studenten zichzelf inschrijven en houd live bij wie aan
          de beurt is, wie geholpen is en wanneer er pauze is.
        </p>
      </section>

      <section className="home-switcher">
        <article className="card home-card">
          <span className="pill">Docent</span>
          <h2>Open docentdashboard</h2>
          <p className="muted">
            Open en sluit een queue, plan of start een pauze en handel tickets af als geholpen,
            overgeslagen of afwezig.
          </p>
          <Link href="/teacher" className="button home-button">
            Open docentdashboard
          </Link>
        </article>

        <article className="card home-card">
          <span className="pill warn">Student</span>
          <h2>Open studentenportaal</h2>
          <p className="muted">
            Schrijf je in, krijg een nummer en volg live of jij bijna aan de beurt bent.
          </p>
          <Link href="/student" className="button secondary home-button">
            Open studentenportaal
          </Link>
        </article>
      </section>
    </main>
  );
}
