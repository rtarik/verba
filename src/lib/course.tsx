/**
 * The current course, as React context.
 *
 * Routes are /:lang/..., and CourseLayout provides the matching Course here.
 * Components read content and build links through these hooks, so none of
 * them needs to know which course it is showing.
 */
import { createContext, useCallback, useContext, type ReactNode } from 'react'
import type { Course } from './content'

const CourseContext = createContext<Course | null>(null)

export function CourseProvider({ course, children }: { course: Course; children: ReactNode }) {
  return <CourseContext.Provider value={course}>{children}</CourseContext.Provider>
}

export function useCourse(): Course {
  const course = useContext(CourseContext)
  if (!course) throw new Error('useCourse() outside a CourseProvider')
  return course
}

/** Prefix an in-course path with the course: to('/read/x') -> '/es/read/x'. */
export function useCoursePath(): (path: string) => string {
  const { lang } = useCourse()
  return useCallback((path: string) => `/${lang}${path === '/' ? '' : path}`, [lang])
}
