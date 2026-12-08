import Link from "next/link";
import { isAuthSessionMissingError, type User } from "@supabase/supabase-js";
import { AppShell } from "@/app/components/app-shell";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { SCENARIOS } from "@/lib/simulator/scenarios";

export const dynamic = "force-dynamic";
const practices = [
  { href: "/check-in", title: "Daily check-in", description: "Name what you’re feeling and add a note about what’s on your mind." },
  { href: "/journal", title: "Private journal", description: "Write freely, return to past entries, and edit your thoughts as they develop." },
  { href: "/reflections", title: "Guided reflection", description: "Separate facts from assumptions, explore another perspective, and revisit your reflections." },
  { href: "/simulator", title: "AI relationship simulator", description: "Practise six everyday relationship conversations in Quiz or Custom Response Mode, then reflect on what happened." },
];
function getDisplayName(user: User) {
  const displayName = user.user_metadata?.display_name;
  return typeof displayName === "string" && displayName.trim() ? displayName.trim().split(/\s+/)[0] : "there";
}
export default async function HomePage() {
  let user: User | null = null;
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const { data: { user: authenticatedUser }, error } = await supabase.auth.getUser();
    if (error && !isAuthSessionMissingError(error)) throw error;
    user = authenticatedUser;
  }
  const today = new Intl.DateTimeFormat("en", { weekday: "long", month: "long", day: "numeric" }).format(new Date());
  return <AppShell activePage="home" email={user?.email}>
    <div className="dashboard-heading">
      <div><p className="dashboard-date">{today}</p>
        <h1>{user ? `Welcome back, ${getDisplayName(user)}` : "Welcome to your space"}</h1>
        <p className="dashboard-intro">A little space to check in, write, reflect and practise connecting with the people who matter.</p>
      </div>
      {user && <Link className="dashboard-account-chip" href="/account"><span aria-hidden="true">{user.email?.slice(0, 1).toUpperCase() ?? "B"}</span><span>Account</span></Link>}
    </div>
    {user ? <section aria-labelledby="practice-conversation" className="dashboard-feature">
      <div className="feature-copy"><p className="eyebrow">A SPACE TO TRY SOMETHING DIFFERENT</p>
        <h2 id="practice-conversation">Practise the conversations that matter.</h2>
        <p>From sharing good news to asking for personal space, explore how both people shape a conversation. Six fictional situations, your own responses, and room to try again.</p>
      </div>
      <Link className="feature-link" href="/simulator">Choose a conversation <span aria-hidden="true">→</span></Link>
    </section> : <section className="guest-welcome">
      <p className="eyebrow">YOUR SPACE, WHEN YOU’RE READY</p><h2>Start with a moment for yourself.</h2>
      <p>Create an account for private check-ins, a journal, guided reflections and fictional relationship practice. Choose a tool below to get started.</p>
      <div className="guest-welcome-actions"><Link className="button button-primary" href="/signup">Create your account</Link><Link className="guest-login" href="/login">I already have an account</Link></div>
    </section>}
    <section aria-labelledby="your-practices" className="dashboard-section">
      <div className="section-heading"><div><p className="eyebrow">YOUR PRACTICES</p><h2 id="your-practices">Find what you need today</h2></div>
        <span className="section-caption">{user ? "Four ways to make space for yourself" : "Sign in to make these tools yours"}</span>
      </div>
      <div className="dashboard-tools">{practices.map(practice => <Link className="dashboard-tool" href={practice.href} key={practice.href}>
        <span className="tool-status">{user ? "AVAILABLE" : "SIGN IN TO USE"}</span><h3>{practice.title}</h3><p>{practice.description}</p><span className="tool-arrow" aria-hidden="true">↗</span>
      </Link>)}</div>
    </section>
    <section aria-labelledby="relationship-scenarios" className="dashboard-section">
      <div className="section-heading"><div><p className="eyebrow">RELATIONSHIP PRACTICE</p><h2 id="relationship-scenarios">Which conversation feels familiar?</h2></div><span className="section-caption">Six fictional scenarios · up to five turns</span></div>
      <div className="dashboard-tools">{SCENARIOS.map(scenario => <Link className="dashboard-tool" href={`/simulator?scenario=${scenario.id}`} key={scenario.id}>
        <span className="tool-status">QUIZ + CUSTOM RESPONSE</span><h3>{scenario.title}</h3><p>{scenario.description}</p><span className="tool-arrow" aria-hidden="true">↗</span>
      </Link>)}</div>
      <p className="dashboard-intro">AI-generated practice, not therapy or a prediction about a real relationship. Both people contribute to the outcome.</p>
    </section>
    {user && <aside className="dashboard-footnote"><span aria-hidden="true" className="privacy-dot" />Your personal check-ins, journal and reflections stay connected to your account. Simulator responses are shared with OpenAI only after you consent.</aside>}
  </AppShell>;
}
