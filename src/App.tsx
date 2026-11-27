import { useEffect } from 'react'
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import Library from './routes/Library'
import Reader from './routes/Reader'
import Grammar from './routes/Grammar'
import Practice from './routes/Practice'
import Stats from './routes/Stats'
import { ThemeToggle } from './components/ThemeToggle'
import { DEFAULT_LANG, getCourse, isOpen, languageById, languages } from './lib/content'
import { CourseProvider, useCourse, useCoursePath } from './lib/course'
import { lastCourse, rememberCourse } from './lib/storage'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<ToLastCourse />} />
      <Route path="/:lang/*" element={<CourseLayout />} />
    </Routes>
  )
}

/** "/" opens the course the reader was last in. */
function ToLastCourse() {
  const last = lastCourse()
  const lang = last && isOpen(languageById(last)) ? last : DEFAULT_LANG
  return <Navigate to={`/${lang}`} replace />
}

function CourseLayout() {
  const { lang = '' } = useParams()
  const location = useLocation()
  const meta = languageById(lang)
  const open = isOpen(meta)

  useEffect(() => {
    if (open) rememberCourse(lang)
  }, [lang, open])

  // Links from before there were two courses (#/read/<id>, #/grammar, ...)
  // have no course prefix. They were all Spanish.
  if (!meta) return <Navigate to={`/${DEFAULT_LANG}${location.pathname}${location.search}`} replace />
  // A planned or draft course is not open yet; the switch lists it as coming soon.
  if (!open) return <Navigate to={`/${DEFAULT_LANG}`} replace />

  return (
    <CourseProvider course={getCourse(lang)}>
      <Shell />
    </CourseProvider>
  )
}

function Shell() {
  const course = useCourse()
  const to = useCoursePath()
  const conjugation = course.meta.features.conjugation

  // The static <title> in index.html names Spanish, for links shared before a
  // second course existed. Each course retitles the page once it opens.
  useEffect(() => {
    document.title = `Verba — Learn ${course.meta.name} by Reading`
  }, [course.meta.name])

  const tabs = [
    { to: to('/'), label: 'Read', end: true },
    { to: to('/grammar'), label: 'Grammar', end: false },
    ...(conjugation ? [{ to: to('/practice'), label: 'Practice', end: false }] : []),
    { to: to('/stats'), label: 'Progress', end: false },
  ]

  return (
    <div className="min-h-full" data-script={course.meta.features.pinyin ? 'han' : undefined}>
      <header className="sticky top-0 z-40 backdrop-blur" style={{ background: 'color-mix(in srgb, var(--paper) 88%, transparent)', borderBottom: '1px solid var(--edge)' }}>
        {/* Phone spacing is tight on purpose: at 375px the wordmark, four tabs,
            the course switch and the theme toggle fit with only a few px spare. */}
        <div className="mx-auto flex max-w-5xl items-center gap-2 px-3 py-3 sm:gap-6 sm:px-5">
          <NavLink to={to('/')} className="text-lg font-semibold tracking-tight" style={{ fontFamily: 'var(--font-reading)' }}>
            Verba
          </NavLink>
          <nav className="flex gap-1.5 text-sm sm:gap-4">
            {tabs.map((t) => (
              <NavLink
                key={t.to}
                to={t.to}
                end={t.end}
                style={({ isActive }) => ({ color: isActive ? 'var(--accent)' : 'var(--ink-soft)' })}
              >
                {t.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            {languages.length > 1 && <CourseSwitch />}
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="pb-16">
        <Routes>
          <Route index element={<Library />} />
          <Route path="read/:id" element={<Reader />} />
          <Route path="grammar" element={<Grammar />} />
          <Route path="grammar/:id" element={<Grammar />} />
          {conjugation && <Route path="practice" element={<Practice />} />}
          <Route path="stats" element={<Stats />} />
          <Route path="*" element={<Navigate to={to('/')} replace />} />
        </Routes>
      </main>
    </div>
  )
}

/**
 * Which course you are reading. A native select under a short visible label:
 * it stays one button wide in the header on a phone, and the option list is
 * the platform's own, so it works by keyboard and touch for free.
 */
function CourseSwitch() {
  const { lang, meta } = useCourse()
  const navigate = useNavigate()
  return (
    <label
      className="relative grid h-7 min-w-7 cursor-pointer place-items-center rounded-lg px-1.5 text-xs font-medium uppercase sm:h-8 sm:min-w-8 sm:px-2"
      style={{ color: 'var(--ink-soft)', border: '1px solid var(--edge)' }}
      title={`Course: ${meta.name}`}
    >
      <span aria-hidden="true">{lang}</span>
      <select
        value={lang}
        onChange={(e) => navigate(`/${e.target.value}`)}
        aria-label="Course"
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        {languages.map((l) => (
          <option key={l.id} value={l.id} disabled={!isOpen(l)}>
            {l.nativeName} · {l.name}
            {!isOpen(l) ? ' (coming soon)' : l.status === 'draft' ? ' (draft, dev only)' : ''}
          </option>
        ))}
      </select>
    </label>
  )
}
