import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, test } from 'vitest'
import App from './App'

test('renders the application shell', () => {
  render(<MemoryRouter><App /></MemoryRouter>)

  expect(screen.getByRole('heading', { name: 'Event Ticket Booking System' })).toBeInTheDocument()
})
