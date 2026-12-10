import { beforeAll, describe, expect, it } from 'vitest'
import i18n from '../../shared/i18n'
import { shareMessage } from './shareMessage'

const calendar = { from_name: 'John', start_date: '2026-12-01', day_count: 24, share_url: 'https://drops.example/c/AbCdEfGh1234' }

describe('the share message', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en')
  })

  it('names the sender, how many songs and when, and ends with the link', () => {
    const message = shareMessage(i18n.t, calendar, 'en')
    expect(message).toContain('John made you a musical advent calendar: 24 songs, one a day (')
    expect(message).toContain('Dec')
    expect(message.endsWith('Open it here: https://drops.example/c/AbCdEfGh1234')).toBe(true)
  })

  it('says one song, not "1 songs", for a one day calendar', () => {
    const message = shareMessage(i18n.t, { ...calendar, day_count: 1 }, 'en')
    expect(message).toContain('one song (')
    expect(message).not.toContain('1 songs')
  })

  it('is written in the creator language and keeps the link whole', async () => {
    await i18n.changeLanguage('fr')
    const message = shareMessage(i18n.t, calendar, 'fr')
    await i18n.changeLanguage('en')
    expect(message).toContain("John t'a fait un calendrier de l'avent musical : 24 chansons, une par jour")
    expect(message).toContain('https://drops.example/c/AbCdEfGh1234')
  })
})
