import { useEffect, useState } from "react";
import Container from "../../components/container/Container";
import { useApp } from "../../context/AppContext";
import { useAxiosPublic } from "../../hooks/useAxiosPublic";
import { useSiteSettings } from "../../hooks/useSiteSettings";
import { usePageMeta } from "../../hooks/usePageMeta";

const ContactPage = () => {
  const { user } = useApp();
  const axiosPublic = useAxiosPublic();
  const { brand } = useSiteSettings();

  usePageMeta({
    title: `Contact Us — ${brand}`,
    description: `Get in touch with ${brand} support for billing, stream help, or general inquiries.`,
  });

  const [name, setName] = useState(user?.name || "");
  const [email, setEmail] = useState(user?.email || "");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (user?.name && !name) setName(user.name);
    if (user?.email && !email) setEmail(user.email);
  }, [user, name, email]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const cleanName = name.trim();
    const cleanEmail = email.trim();
    const cleanSubject = subject.trim();
    const cleanMessage = message.trim();

    if (cleanName.length < 2) {
      setError("Please enter your name.");
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (cleanMessage.length < 5) {
      setError("Please enter a message (at least 5 characters).");
      return;
    }

    setSubmitting(true);
    try {
      await axiosPublic.post("/contact", {
        name: cleanName,
        email: cleanEmail,
        subject: cleanSubject || "General Inquiry",
        message: cleanMessage,
      });
      setSubmitted(true);
      setSubject("");
      setMessage("");
    } catch (err) {
      setError(err.response?.data?.error || "Failed to send message. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Container>
      <div className="mx-auto flex min-h-[calc(100vh-12rem)] max-w-xl items-center justify-center py-10">
        <div className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[var(--bg-surface)] p-6 sm:p-7 shadow-xl space-y-5">
          <div className="text-center space-y-1.5">
            <span className="inline-flex items-center rounded-full bg-[var(--accent)]/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">
              Support
            </span>
            <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Contact Us
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Have a question about your subscription, streams, or account? Send us a message and our team will reply to your email.
            </p>
          </div>

          {submitted ? (
            <div className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent)]/10 p-5 text-center space-y-3">
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent)] text-slate-950 text-base font-black">
                ✓
              </div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Message Sent!
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Thank you for reaching out. We&apos;ve received your message and will reply to{" "}
                <span className="font-semibold text-slate-900 dark:text-white">{email}</span> shortly.
              </p>
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="inline-flex items-center justify-center rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-bold text-slate-950 hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
              >
                Send Another Message
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              toolname="submit_contact_message"
              tooldescription="Submit a support or general inquiry message to ViaPlayCast."
              className="space-y-3.5"
            >
              {error && (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs font-medium text-red-500 dark:text-red-400">
                  {error}
                </div>
              )}

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="contact-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Your Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    required
                    maxLength={120}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="John Doe"
                    className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0e121a] px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="contact-email"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Email Address <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="contact-email"
                    type="email"
                    required
                    maxLength={160}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0e121a] px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="contact-subject"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Subject
                </label>
                <input
                  id="contact-subject"
                  type="text"
                  maxLength={200}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Billing, stream issue, account help..."
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0e121a] px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="contact-message"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Message <span className="text-red-500">*</span>
                </label>
                <textarea
                  id="contact-message"
                  required
                  rows={4}
                  maxLength={5000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Write your message here..."
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0e121a] px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-[var(--accent)] focus:outline-none resize-y"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-[var(--accent)] px-5 py-2.5 text-xs font-bold text-slate-950 hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {submitting ? "Sending..." : "Send Message"}
              </button>
            </form>
          )}
        </div>
      </div>
    </Container>
  );
};

export default ContactPage;
