import { ChevronDown, Search } from 'lucide-react'
import type { SubmitEvent } from 'react'

type EventFiltersProps = {
  categories: string[]
  hasFilters: boolean
  onSearch: (query: string) => void
}

const inputStyle = 'mt-1.5 w-full min-w-0 rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-base text-stone-950 placeholder:text-stone-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700'

export default function EventFilters({ categories, hasFilters, onSearch }: EventFiltersProps) {
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const query = new URLSearchParams()
    new FormData(event.currentTarget).forEach((value, key) => {
      if (typeof value === 'string' && value.trim()) query.set(key, value.trim())
    })
    onSearch(query.toString())
  }

  return (
    <form onSubmit={submit} onReset={() => { if (hasFilters) onSearch('') }}
      aria-label="Search events"
      className="rounded-2xl border border-stone-200 bg-white p-4 text-stone-900 shadow-sm sm:p-6">
      <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto]">
        <label className="block min-w-0 text-sm font-semibold">
          Event name
          <input name="name" type="search" placeholder="Search by name" className={inputStyle} />
        </label>
        <label className="block min-w-0 text-sm font-semibold">
          Venue
          <input name="venue" type="search" placeholder="Any venue" className={inputStyle} />
        </label>
        <label className="block min-w-0 text-sm font-semibold">
          Category
          <input name="category" list="event-categories" placeholder="All categories" className={inputStyle} />
        </label>
        <datalist id="event-categories">
          {categories.map((category) => <option key={category} value={category} />)}
        </datalist>
        <button type="submit" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-teal-800 px-5 text-sm font-semibold text-white hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700">
          <Search size={17} aria-hidden="true" />
          Search
        </button>
      </div>

      <div className="mt-5 flex items-start gap-4 border-t border-stone-200 pt-4">
        <details className="group min-w-0 flex-1">
          <summary className="flex w-fit cursor-pointer list-none items-center gap-2 rounded text-sm font-semibold text-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 [&::-webkit-details-marker]:hidden">
            <ChevronDown size={16} aria-hidden="true" className="transition-transform group-open:rotate-180" />
            Date and price filters
          </summary>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block min-w-0 text-sm font-semibold">
              Start date <span className="font-normal text-stone-600">(UTC)</span>
              <input name="startDate" type="date" className={inputStyle} />
            </label>
            <label className="block min-w-0 text-sm font-semibold">
              End date <span className="font-normal text-stone-600">(UTC)</span>
              <input name="endDate" type="date" className={inputStyle} />
            </label>
            <label className="block min-w-0 text-sm font-semibold">
              Minimum price
              <input name="minPrice" type="number" min="0" step="any" placeholder="No minimum" className={inputStyle} />
            </label>
            <label className="block min-w-0 text-sm font-semibold">
              Maximum price
              <input name="maxPrice" type="number" min="0" step="any" placeholder="No maximum" className={inputStyle} />
            </label>
          </div>
        </details>
        <button type="reset" className="shrink-0 rounded text-sm font-medium text-stone-700 underline underline-offset-4 hover:text-teal-900">
          Clear filters
        </button>
      </div>
    </form>
  )
}
