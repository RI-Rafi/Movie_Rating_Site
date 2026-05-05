import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Database, Download, Plus } from 'lucide-react'
import api from '../api/axios'
import { useAuth } from '../context/AuthContext'

const emptyForm = {
  title: '',
  media_type: 'movie',
  release_date: '',
  synopsis: '',
  poster_url: '',
  genres: '',
  runtime: '',
  box_office: '',
  total_seasons: '',
  tv_status: '',
  source_material: '',
  total_episodes: '',
}

const inputClass = 'input-dark text-sm'

export default function AdminAddMedia() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState(emptyForm)
  const [imdbLink, setImdbLink] = useState('')
  const [loadingFetch, setLoadingFetch] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const isAdmin = user?.email?.toLowerCase() === 'admin@mail.com'

  const subtypeTitle = useMemo(() => {
    if (form.media_type === 'movie') return 'Movie details'
    if (form.media_type === 'tv') return 'TV details'
    return 'Anime details'
  }, [form.media_type])

  const update = (key, value) => {
    setForm(prev => ({ ...prev, [key]: value }))
  }

  const fetchFromImdb = async () => {
    const link = imdbLink.trim()
    if (!link) return
    setLoadingFetch(true)
    setError('')
    setMessage('')
    try {
      const { data } = await api.post('/media/admin/fetch-imdb', {
        imdb_link: link,
        media_type: form.media_type,
      })
      setForm(prev => ({
        ...prev,
        title: data.title || prev.title,
        media_type: data.media_type || prev.media_type,
        release_date: data.release_date || prev.release_date,
        synopsis: data.synopsis || prev.synopsis,
        poster_url: data.poster_url || prev.poster_url,
      }))
      setMessage('Fetched available IMDb metadata.')
    } catch (e) {
      setError(e.response?.data?.detail || 'Could not fetch IMDb metadata.')
    } finally {
      setLoadingFetch(false)
    }
  }

  const submit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError('')
    setMessage('')

    const payload = {
      title: form.title.trim(),
      media_type: form.media_type,
      release_date: form.release_date || null,
      synopsis: form.synopsis || null,
      poster_url: form.poster_url || null,
      genres: form.genres.split(',').map(g => g.trim()).filter(Boolean),
      runtime: form.runtime ? Number(form.runtime) : null,
      box_office: form.box_office ? Number(form.box_office) : null,
      total_seasons: form.total_seasons ? Number(form.total_seasons) : null,
      tv_status: form.tv_status || null,
      source_material: form.source_material || null,
      total_episodes: form.total_episodes ? Number(form.total_episodes) : null,
    }

    try {
      const { data } = await api.post('/media/admin', payload)
      navigate(`/media/${data.media_id}`)
    } catch (e) {
      setError(e.response?.data?.detail || 'Could not add media.')
    } finally {
      setSaving(false)
    }
  }

  if (!isAdmin) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20">
        <Link to="/" className="btn-ghost inline-flex items-center gap-2 px-4 py-2 text-sm mb-6">
          <ArrowLeft size={16} />
          Home
        </Link>
        <div className="glass-card rounded-xl p-8">
          <h1 className="text-2xl font-bold text-white mb-2">Admin access required</h1>
          <p className="text-sm text-muted">Log in with the admin account to add media directly.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <Link to="/" className="btn-ghost inline-flex items-center gap-2 px-4 py-2 text-sm mb-6">
        <ArrowLeft size={16} />
        Home
      </Link>

      <div className="mb-8">
        <h1 className="text-3xl font-black text-white mb-2">Add Media</h1>
        <p className="text-sm text-muted">Create movies, TV series, and anime records directly.</p>
      </div>

      <div className="glass-card rounded-xl p-5 mb-6">
        <label className="block text-xs font-semibold text-silver mb-2">IMDb fetch link</label>
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            value={imdbLink}
            onChange={(e) => setImdbLink(e.target.value)}
            placeholder="https://www.imdb.com/title/tt0133093/"
            className={inputClass}
          />
          <button
            type="button"
            onClick={fetchFromImdb}
            disabled={loadingFetch}
            className="btn-primary inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm whitespace-nowrap disabled:opacity-50"
          >
            <Download size={16} />
            {loadingFetch ? 'Fetching...' : 'Fetch'}
          </button>
        </div>
      </div>

      <form onSubmit={submit} className="glass-card rounded-xl p-5 sm:p-6">
        {(message || error) && (
          <div
            className="mb-5 rounded-lg px-4 py-3 text-sm"
            style={{
              background: error ? 'rgba(248,113,113,0.08)' : 'rgba(52,211,153,0.08)',
              border: error ? '1px solid rgba(248,113,113,0.18)' : '1px solid rgba(52,211,153,0.18)',
              color: error ? '#fca5a5' : '#86efac',
            }}
          >
            {error || message}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <label className="block">
            <span className="block text-xs font-semibold text-silver mb-2">Title</span>
            <input required value={form.title} onChange={(e) => update('title', e.target.value)} className={inputClass} />
          </label>

          <label className="block">
            <span className="block text-xs font-semibold text-silver mb-2">Media type</span>
            <select value={form.media_type} onChange={(e) => update('media_type', e.target.value)} className={inputClass}>
              <option value="movie">Movie</option>
              <option value="tv">TV Series</option>
              <option value="anime">Anime</option>
            </select>
          </label>

          <label className="block">
            <span className="block text-xs font-semibold text-silver mb-2">Release date</span>
            <input type="date" value={form.release_date || ''} onChange={(e) => update('release_date', e.target.value)} className={inputClass} />
          </label>

          <label className="block">
            <span className="block text-xs font-semibold text-silver mb-2">Poster URL</span>
            <input value={form.poster_url} onChange={(e) => update('poster_url', e.target.value)} className={inputClass} />
          </label>

          <label className="block md:col-span-2">
            <span className="block text-xs font-semibold text-silver mb-2">Categories / genres</span>
            <input
              value={form.genres}
              onChange={(e) => update('genres', e.target.value)}
              placeholder="Action, Science Fiction, Drama"
              className={inputClass}
            />
          </label>

          <label className="block md:col-span-2">
            <span className="block text-xs font-semibold text-silver mb-2">Synopsis</span>
            <textarea
              value={form.synopsis}
              onChange={(e) => update('synopsis', e.target.value)}
              rows={5}
              className={`${inputClass} resize-none`}
            />
          </label>
        </div>

        <div className="mt-8 pt-6 border-t border-white/10">
          <h2 className="flex items-center gap-2 text-lg font-bold text-white mb-5">
            <Database size={18} className="text-silver" />
            {subtypeTitle}
          </h2>

          {form.media_type === 'movie' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <label className="block">
                <span className="block text-xs font-semibold text-silver mb-2">Runtime minutes</span>
                <input type="number" min="0" value={form.runtime} onChange={(e) => update('runtime', e.target.value)} className={inputClass} />
              </label>
              <label className="block">
                <span className="block text-xs font-semibold text-silver mb-2">Box office USD</span>
                <input type="number" min="0" value={form.box_office} onChange={(e) => update('box_office', e.target.value)} className={inputClass} />
              </label>
            </div>
          )}

          {form.media_type === 'tv' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <label className="block">
                <span className="block text-xs font-semibold text-silver mb-2">Total seasons</span>
                <input type="number" min="0" value={form.total_seasons} onChange={(e) => update('total_seasons', e.target.value)} className={inputClass} />
              </label>
              <label className="block">
                <span className="block text-xs font-semibold text-silver mb-2">Status</span>
                <input value={form.tv_status} onChange={(e) => update('tv_status', e.target.value)} placeholder="Ongoing, Ended, Cancelled" className={inputClass} />
              </label>
            </div>
          )}

          {form.media_type === 'anime' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <label className="block">
                <span className="block text-xs font-semibold text-silver mb-2">Source material</span>
                <input value={form.source_material} onChange={(e) => update('source_material', e.target.value)} placeholder="Manga, Light Novel, Original" className={inputClass} />
              </label>
              <label className="block">
                <span className="block text-xs font-semibold text-silver mb-2">Total episodes</span>
                <input type="number" min="0" value={form.total_episodes} onChange={(e) => update('total_episodes', e.target.value)} className={inputClass} />
              </label>
            </div>
          )}
        </div>

        <div className="flex justify-end mt-8">
          <button type="submit" disabled={saving} className="btn-primary inline-flex items-center gap-2 px-6 py-2.5 text-sm disabled:opacity-50">
            <Plus size={16} />
            {saving ? 'Adding...' : 'Add media'}
          </button>
        </div>
      </form>
    </div>
  )
}
