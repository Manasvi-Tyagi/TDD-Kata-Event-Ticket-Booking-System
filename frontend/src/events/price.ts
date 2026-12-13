const priceFormat = new Intl.NumberFormat(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function formatPrice(value: string) {
  return priceFormat.format(value as `${number}`)
}

export function estimatePrice(price: string, quantity: number) {
  const [whole, fraction = ''] = price.split('.')
  const cents = (BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))) * BigInt(quantity)
  return formatPrice(`${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`)
}
