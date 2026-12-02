import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import i18n from '../../shared/i18n'
import { RatingFaces } from './RatingFaces'
import { parseRatings } from './useRatings'

beforeAll(async () => {
  await i18n.changeLanguage('en')
})
afterEach(cleanup)

describe('rating faces', () => {
  it('offer five named scores and report the one picked', () => {
    const onRate = vi.fn()
    render(<RatingFaces value={null} state="idle" message={null} onRate={onRate} />)
    expect(screen.getAllByRole('radio')).toHaveLength(5)
    expect(screen.getByText('Rate this song')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: '4 out of 5: Love it' }))
    expect(onRate).toHaveBeenCalledWith(4)
  })

  it('show the chosen face solid and say when it is saved', () => {
    render(<RatingFaces value={5} state="saved" message={null} onRate={() => {}} />)
    const fire = screen.getByRole('radio', { name: '5 out of 5: Fire' }) as HTMLInputElement
    expect(fire.checked).toBe(true)
    expect(document.querySelectorAll('.face-on')).toHaveLength(1)
    expect(document.querySelector('.face-on')?.classList.contains('face-5')).toBe(true)
    expect(screen.getByRole('status').textContent).toBe('Saved')
  })

  it('put a failure in an alert', () => {
    render(<RatingFaces value={null} state="failed" message="Not saved. Slow down a little, then try again." onRate={() => {}} />)
    expect(screen.getByRole('alert').textContent).toContain('Slow down')
  })
})

describe('saved ratings from the server', () => {
  it('keep only whole days with a score from 1 to 5', () => {
    expect(parseRatings({ '2': 5, '3': 0, '4': 'x', x: 3, '7': 4.5, '9': 1 })).toEqual({ 2: 5, 9: 1 })
  })
})
