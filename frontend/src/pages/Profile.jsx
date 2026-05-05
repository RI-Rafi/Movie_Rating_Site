import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { User, Pencil, Check, X, Mail, Send } from 'lucide-react'
import api from '../api/axios'
import { useAuth } from '../context/AuthContext'
import LoadingSpinner from '../components/LoadingSpinner'

const ADMIN_EMAIL = 'admin@mail.com'

export default function Profile() {
  const { logout } = useAuth()

  const [profile, setProfile] = useState(null)
  const [stats, setStats] = useState({ watchlist: 0, lists: 0 })
  const [activeTab, setActiveTab] = useState('profile')
  const [feedback, setFeedback] = useState([])
  const [feedbackForm, setFeedbackForm] = useState({ subject: '', body: '' })
  const [replyDrafts, setReplyDrafts] = useState({})
  const [feedbackMessage, setFeedbackMessage] = useState('')
  const [feedbackError, setFeedbackError] = useState('')
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ FName: '', LName: '' })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const isAdmin = profile?.email?.toLowerCase() === ADMIN_EMAIL
  const unreadReplies = feedback.filter(item => item.admin_reply && !item.is_reply_read).length

  const loadFeedback = async (email = profile?.email) => {
    const admin = email?.toLowerCase() === ADMIN_EMAIL
    const { data } = await api.get(admin ? '/feedback/admin' : '/feedback/mine')
    setFeedback(data)
  }

  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const [pRes, wRes, lRes] = await Promise.all([
          api.get('/users/me'),
          api.get('/watchlist'),
          api.get('/lists'),
        ])
        setProfile(pRes.data)
        setForm({ FName: pRes.data.FName, LName: pRes.data.LName })
        setStats({ watchlist: wRes.data.length, lists: lRes.data.length })

        const admin = pRes.data.email?.toLowerCase() === ADMIN_EMAIL
        const { data } = await api.get(admin ? '/feedback/admin' : '/feedback/mine')
        setFeedback(data)
      } catch (e) {
        console.error(e)
      } finally {
        setLoading(false)
      }
    }
    fetchProfile()
  }, [])

  const saveProfile = async () => {
    setSaving(true)
    setError('')
    try {
      const { data } = await api.put('/users/me', form)
      setProfile(data)
      localStorage.setItem('user', JSON.stringify(data))
      setEditing(false)
    } catch (e) {
      setError(e.response?.data?.detail || 'Update failed.')
    } finally {
      setSaving(false)
    }
  }

  const sendFeedback = async (e) => {
    e.preventDefault()
    setFeedbackMessage('')
    setFeedbackError('')
    try {
      await api.post('/feedback', feedbackForm)
      setFeedbackForm({ subject: '', body: '' })
      await loadFeedback()
      setFeedbackMessage('Feedback sent to admin.')
    } catch (e) {
      setFeedbackError(e.response?.data?.detail || 'Could not send feedback.')
    }
  }

  const sendReply = async (feedbackId) => {
    const reply = replyDrafts[feedbackId]?.trim()
    if (!reply) return
    setFeedbackMessage('')
    setFeedbackError('')
    try {
      await api.post(`/feedback/admin/${feedbackId}/reply`, { reply })
      setReplyDrafts(prev => ({ ...prev, [feedbackId]: '' }))
      await loadFeedback()
      setFeedbackMessage('Reply sent. The user will see a notification.')
    } catch (e) {
      setFeedbackError(e.response?.data?.detail || 'Could not send reply.')
    }
  }

  const markRead = async (feedbackId) => {
    await api.patch(`/feedback/${feedbackId}/read`)
    await loadFeedback()
    window.dispatchEvent(new Event('feedback:refresh'))
  }

  if (loading) return <LoadingSpinner text="Loading profile..." />

  const initials = `${profile?.FName?.[0] || ''}${profile?.LName?.[0] || ''}`.toUpperCase()

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12 animate-fade-in">
      <div className="flex gap-2 mb-6">
        {[
          ['profile', 'Profile', 0],
          ['feedback', isAdmin ? 'Admin Inbox' : 'Feedback', unreadReplies],
        ].map(([key, label, count]) => (
          <button
            key={key}
            onClick={() => setActiveTab(key)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              activeTab === key ? 'text-white' : 'text-silver hover:text-white hover:bg-white/5'
            }`}
            style={activeTab === key ? { background: 'rgba(255,255,255,0.08)' } : { border: '1px solid var(--border)' }}
          >
            {label}
            {count > 0 && (
              <span className="ml-2 inline-flex min-w-5 h-5 items-center justify-center rounded-full bg-white text-black text-xs font-bold">
                {count}
              </span>
            )}
          </button>
        ))}
      </div>

      {activeTab === 'profile' && (
        <>
          <div className="glass-card rounded-2xl p-8 mb-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6">
              <div className="w-20 h-20 rounded-2xl flex items-center justify-center text-2xl font-black text-white flex-shrink-0"
                style={{ background: 'linear-gradient(135deg, #2a2a2a, #111111)', border: '1px solid rgba(255,255,255,0.1)' }}>
                {initials || <User size={28} />}
              </div>

              <div className="flex-1">
                {editing ? (
                  <div className="space-y-3">
                    {error && <p className="text-sm text-red-400">{error}</p>}
                    <div className="flex gap-3">
                      <input value={form.FName} onChange={e => setForm(f => ({ ...f, FName: e.target.value }))}
                        placeholder="First name" className="input-dark" />
                      <input value={form.LName} onChange={e => setForm(f => ({ ...f, LName: e.target.value }))}
                        placeholder="Last name" className="input-dark" />
                    </div>
                    <div className="flex gap-2">
                      <button onClick={saveProfile} disabled={saving}
                        className="btn-primary flex items-center gap-1.5 px-4 py-2 text-sm disabled:opacity-50">
                        <Check size={14} /> {saving ? 'Saving...' : 'Save'}
                      </button>
                      <button onClick={() => setEditing(false)} className="btn-ghost flex items-center gap-1.5 px-4 py-2 text-sm">
                        <X size={14} /> Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-3 mb-1">
                      <h1 className="text-2xl font-bold text-white">{profile?.FName} {profile?.LName}</h1>
                      <button onClick={() => setEditing(true)}
                        className="text-muted hover:text-silver transition-colors p-1">
                        <Pencil size={14} />
                      </button>
                    </div>
                    <p className="text-sm text-muted">{profile?.email}</p>
                    <p className="text-xs text-muted/60 mt-1">
                      Member since {new Date(profile?.created_at).toLocaleDateString()}
                    </p>
                    <div className="flex items-center gap-2 mt-2">
                      <p className="text-xs text-muted/50 font-mono truncate max-w-[220px]">{profile?.user_id}</p>
                      <button
                        onClick={() => navigator.clipboard.writeText(profile?.user_id)}
                        className="text-xs text-muted hover:text-silver transition-colors whitespace-nowrap flex-shrink-0"
                        title="Copy user ID">
                        Copy ID
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 mt-8 pt-6" style={{ borderTop: '1px solid var(--border)' }}>
              {[
                { label: 'Watchlist', value: stats.watchlist, to: '/watchlist' },
                { label: 'Custom Lists', value: stats.lists, to: '/lists' },
              ].map(({ label, value, to }) => (
                <Link key={label} to={to}
                  className="text-center p-4 rounded-xl transition-all hover:bg-white/5"
                  style={{ border: '1px solid var(--border)' }}>
                  <div className="text-2xl font-black text-white">{value}</div>
                  <div className="text-xs text-muted mt-1">{label}</div>
                </Link>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[
              { to: '/watchlist', label: 'Watchlist', desc: "Manage what you're watching" },
              { to: '/lists', label: 'My Lists', desc: 'Create and manage custom lists' },
              { to: '/recommendations', label: 'Recommendations', desc: 'Media shared by friends' },
            ].map(({ to, label, desc }) => (
              <Link key={to} to={to} className="glass-card rounded-xl p-5 group">
                <p className="text-sm font-semibold text-pearl group-hover:text-white transition-colors">{label}</p>
                <p className="text-xs text-muted mt-1">{desc}</p>
              </Link>
            ))}
          </div>

          <div className="mt-8 text-center">
            <button onClick={logout}
              className="btn-ghost px-6 py-2.5 text-sm text-red-400/70 hover:text-red-400 border-red-500/10 hover:border-red-500/30">
              Sign out
            </button>
          </div>
        </>
      )}

      {activeTab === 'feedback' && (
        <div className="space-y-6">
          {(feedbackMessage || feedbackError) && (
            <div
              className="rounded-lg px-4 py-3 text-sm"
              style={{
                background: feedbackError ? 'rgba(248,113,113,0.08)' : 'rgba(52,211,153,0.08)',
                border: feedbackError ? '1px solid rgba(248,113,113,0.18)' : '1px solid rgba(52,211,153,0.18)',
                color: feedbackError ? '#fca5a5' : '#86efac',
              }}
            >
              {feedbackError || feedbackMessage}
            </div>
          )}

          {!isAdmin && (
            <form onSubmit={sendFeedback} className="glass-card rounded-2xl p-6">
              <h2 className="flex items-center gap-2 text-xl font-bold text-white mb-5">
                <Mail size={18} className="text-silver" />
                Send Feedback
              </h2>
              <div className="space-y-4">
                <input
                  required
                  value={feedbackForm.subject}
                  onChange={e => setFeedbackForm(f => ({ ...f, subject: e.target.value }))}
                  placeholder="Subject"
                  className="input-dark"
                />
                <textarea
                  required
                  value={feedbackForm.body}
                  onChange={e => setFeedbackForm(f => ({ ...f, body: e.target.value }))}
                  placeholder="Write your feedback for the admin..."
                  rows={5}
                  className="input-dark resize-none"
                />
                <button type="submit" className="btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm">
                  <Send size={15} />
                  Send to admin
                </button>
              </div>
            </form>
          )}

          <div className="glass-card rounded-2xl p-6">
            <h2 className="text-xl font-bold text-white mb-5">
              {isAdmin ? 'Feedback Inbox' : 'My Feedback'}
            </h2>
            {feedback.length === 0 ? (
              <p className="text-sm text-muted">
                {isAdmin ? 'No feedback messages yet.' : 'You have not sent feedback yet.'}
              </p>
            ) : (
              <div className="space-y-4">
                {feedback.map(item => (
                  <div key={item.feedback_id} className="rounded-xl p-4" style={{ border: '1px solid var(--border)' }}>
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-semibold text-pearl">{item.subject}</h3>
                          {!isAdmin && item.admin_reply && !item.is_reply_read && (
                            <span className="badge text-black bg-white">New reply</span>
                          )}
                        </div>
                        <p className="text-xs text-muted mt-1">
                          {isAdmin ? `${item.user_name} - ${item.user_email}` : new Date(item.created_at).toLocaleString()}
                        </p>
                      </div>
                      <span className="badge text-white/60" style={{ background: 'rgba(255,255,255,0.06)' }}>
                        {item.status}
                      </span>
                    </div>
                    <p className="text-sm text-silver whitespace-pre-wrap">{item.body}</p>

                    {item.admin_reply && (
                      <div className="mt-4 rounded-lg p-4 bg-white/5">
                        <p className="text-xs font-semibold text-muted mb-2">Admin reply</p>
                        <p className="text-sm text-pearl whitespace-pre-wrap">{item.admin_reply}</p>
                        {!isAdmin && !item.is_reply_read && (
                          <button onClick={() => markRead(item.feedback_id)} className="btn-ghost px-4 py-2 text-xs mt-3">
                            Mark as read
                          </button>
                        )}
                      </div>
                    )}

                    {isAdmin && (
                      <div className="mt-4 space-y-3">
                        <textarea
                          value={replyDrafts[item.feedback_id] || ''}
                          onChange={e => setReplyDrafts(prev => ({ ...prev, [item.feedback_id]: e.target.value }))}
                          placeholder={item.admin_reply ? 'Write a new reply...' : 'Reply to this feedback...'}
                          rows={3}
                          className="input-dark resize-none"
                        />
                        <button
                          onClick={() => sendReply(item.feedback_id)}
                          className="btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm"
                        >
                          <Send size={14} />
                          Reply
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
