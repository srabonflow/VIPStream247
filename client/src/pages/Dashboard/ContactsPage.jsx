import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAxiosSecure } from "../../hooks/useAxiosSecure";
import ConfirmDeleteModal from "../../components/ConfirmDeleteModal/ConfirmDeleteModal";

const STATUS_BADGES = {
  new: "bg-amber-500/15 text-amber-500 border border-amber-500/30",
  replied: "bg-emerald-500/15 text-emerald-500 border border-emerald-500/30",
  archived: "bg-slate-500/15 text-slate-400 border border-slate-500/30",
};

const ContactsPage = () => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [selectedContact, setSelectedContact] = useState(null);
  const [replySubject, setReplySubject] = useState("");
  const [replyMessage, setReplyMessage] = useState("");
  const [replyFeedback, setReplyFeedback] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-contacts", statusFilter, searchQuery, page],
    queryFn: async () =>
      (
        await axiosSecure.get("/admin/contacts", {
          params: { status: statusFilter, q: searchQuery, page, limit: 20 },
        })
      ).data,
  });

  const contacts = data?.contacts || [];
  const counts = data?.counts || { all: 0, new: 0, replied: 0, archived: 0 };
  const totalPages = data?.totalPages || 1;

  const replyMutation = useMutation({
    mutationFn: async ({ id, subject, message }) =>
      (await axiosSecure.post(`/admin/contacts/${id}/reply`, { subject, message })).data,
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["admin-contacts"] });
      if (res?.contact) setSelectedContact(res.contact);
      setReplyMessage("");
      setReplyFeedback({ type: "success", text: "Reply sent via SMTP successfully!" });
    },
    onError: (err) => {
      setReplyFeedback({
        type: "error",
        text: err.response?.data?.error || "Failed to send reply via SMTP.",
      });
    },
  });

  const statusMutation = useMutation({
    mutationFn: async ({ id, status }) =>
      (await axiosSecure.patch(`/admin/contacts/${id}`, { status })).data,
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["admin-contacts"] });
      if (res?.contact && selectedContact?._id === res.contact._id) {
        setSelectedContact(res.contact);
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id) => (await axiosSecure.delete(`/admin/contacts/${id}`)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-contacts"] });
      if (deleteTarget && selectedContact?._id === deleteTarget._id) {
        setSelectedContact(null);
      }
      setDeleteTarget(null);
    },
  });

  const openModal = (contact) => {
    setSelectedContact(contact);
    setReplySubject(`Re: ${contact.subject || "Your message"}`);
    setReplyMessage("");
    setReplyFeedback(null);
  };

  const handleSearch = (e) => {
    e.preventDefault();
    setPage(1);
    setSearchQuery(searchInput.trim());
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Contact Messages
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            View user inquiries and reply directly using your configured SMTP settings.
          </p>
        </div>

        <form onSubmit={handleSearch} className="flex gap-2">
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search name, email, subject..."
            className="w-56 sm:w-64 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[var(--bg-surface)] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-[var(--accent)] focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-bold text-slate-950 hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
          >
            Search
          </button>
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchInput("");
                setSearchQuery("");
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 dark:border-white/10 px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
            >
              Clear
            </button>
          )}
        </form>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: "all", label: `All (${counts.all})` },
          { key: "new", label: `New (${counts.new})` },
          { key: "replied", label: `Replied (${counts.replied})` },
          { key: "archived", label: `Archived (${counts.archived})` },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => {
              setStatusFilter(tab.key);
              setPage(1);
            }}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
              statusFilter === tab.key
                ? "bg-[var(--accent)] text-slate-950"
                : "border border-slate-200 dark:border-white/10 bg-white dark:bg-[var(--bg-surface)] text-slate-600 dark:text-slate-300 hover:border-[var(--accent)]/40"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Contacts Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[var(--bg-surface)] overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-slate-400">Loading messages...</div>
        ) : contacts.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            No contact messages found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.02] text-xs uppercase text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Sender</th>
                  <th className="px-4 py-3">Subject &amp; Message</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/5">
                {contacts.map((c) => (
                  <tr
                    key={c._id}
                    className="hover:bg-slate-50 dark:hover:bg-white/[0.02] transition-colors"
                  >
                    <td className="px-4 py-3 align-top whitespace-nowrap">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {c.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {c.email}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top max-w-md">
                      <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {c.subject || "General Inquiry"}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                        {c.message}
                      </div>
                      {Array.isArray(c.replies) && c.replies.length > 0 && (
                        <div className="mt-1 text-[11px] font-semibold text-[var(--accent)]">
                          {c.replies.length} {c.replies.length === 1 ? "reply" : "replies"} sent
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top whitespace-nowrap">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                          STATUS_BADGES[c.status] || STATUS_BADGES.new
                        }`}
                      >
                        {c.status || "new"}
                      </span>
                    </td>
                    <td className="px-4 py-3 align-top whitespace-nowrap text-xs text-slate-500 dark:text-slate-400">
                      {c.createdAt ? new Date(c.createdAt).toLocaleString() : "—"}
                    </td>
                    <td className="px-4 py-3 align-top whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openModal(c)}
                          className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
                        >
                          View / Reply
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(c)}
                          className="rounded-lg border border-red-500/30 px-2.5 py-1.5 text-xs font-semibold text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>
            Page {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 dark:border-white/10 px-3 py-1.5 font-semibold disabled:opacity-40 cursor-pointer"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-slate-200 dark:border-white/10 px-3 py-1.5 font-semibold disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* View & Reply Modal */}
      {selectedContact && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#111622] p-5 sm:p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {selectedContact.subject || "General Inquiry"}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  From <span className="font-semibold text-slate-800 dark:text-slate-200">{selectedContact.name}</span> ({selectedContact.email}) •{" "}
                  {selectedContact.createdAt ? new Date(selectedContact.createdAt).toLocaleString() : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedContact(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Status Switcher */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Status:
              </span>
              {["new", "replied", "archived"].map((st) => (
                <button
                  key={st}
                  type="button"
                  disabled={statusMutation.isPending}
                  onClick={() =>
                    statusMutation.mutate({ id: selectedContact._id, status: st })
                  }
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold capitalize cursor-pointer ${
                    selectedContact.status === st
                      ? "bg-[var(--accent)] text-slate-950"
                      : "border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            {/* Original Message */}
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0b0f17] p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                User Message
              </div>
              <p className="whitespace-pre-wrap text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                {selectedContact.message}
              </p>
            </div>

            {/* Previous Replies */}
            {Array.isArray(selectedContact.replies) && selectedContact.replies.length > 0 && (
              <div className="space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Sent Replies ({selectedContact.replies.length})
                </div>
                {selectedContact.replies.map((rep, idx) => (
                  <div
                    key={rep.id || idx}
                    className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5 space-y-1"
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span className="font-semibold text-emerald-400">
                        {rep.subject}
                      </span>
                      <span>
                        {rep.sentBy} • {rep.sentAt ? new Date(rep.sentAt).toLocaleString() : ""}
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                      {rep.message}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {/* Reply Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setReplyFeedback(null);
                replyMutation.mutate({
                  id: selectedContact._id,
                  subject: replySubject,
                  message: replyMessage,
                });
              }}
              className="space-y-3 border-t border-slate-200 dark:border-white/10 pt-4"
            >
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                Reply via SMTP ({selectedContact.email})
              </div>

              {replyFeedback && (
                <div
                  className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
                    replyFeedback.type === "success"
                      ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                      : "bg-red-500/15 text-red-400 border border-red-500/30"
                  }`}
                >
                  {replyFeedback.text}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Email Subject
                </label>
                <input
                  type="text"
                  required
                  value={replySubject}
                  onChange={(e) => setReplySubject(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0b0f17] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Reply Message
                </label>
                <textarea
                  required
                  rows={4}
                  value={replyMessage}
                  onChange={(e) => setReplyMessage(e.target.value)}
                  placeholder="Write your reply to send to the user's email..."
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0b0f17] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-[var(--accent)] focus:outline-none resize-y"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedContact(null)}
                  className="rounded-xl border border-slate-200 dark:border-white/10 px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={replyMutation.isPending || !replyMessage.trim()}
                  className="rounded-xl bg-[var(--accent)] px-5 py-2 text-xs font-bold text-slate-950 hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {replyMutation.isPending ? "Sending..." : "Send Email Reply"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="Delete Contact Message"
        message={
          deleteTarget
            ? `Are you sure you want to delete the message from "${deleteTarget.name}" (${deleteTarget.email})?`
            : ""
        }
        loading={deleteMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget?._id) deleteMutation.mutate(deleteTarget._id);
        }}
      />
    </div>
  );
};

export default ContactsPage;
