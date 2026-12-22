export function summarizeArchive(films) {
  const counts = { physical: 0, physicalSeries: 0, digital: 0, digitalSeries: 0, digitalMovies: 0 }
  const posters = { homePosters: [], digitalPosters: [], digitalMoviePosters: [], digitalSeriesPosters: [], physicalPosters: [], physicalSeriesPosters: [] }
  for (const film of films) {
    const digital = film.mediaType === 'digital'
    const series = film.itemType === 'series'
    const group = digital ? (series ? 'digitalSeries' : 'digitalMovies') : (series ? 'physicalSeries' : 'physical')
    counts[group]++
    if (digital) counts.digital++
    if (!film.poster) continue
    posters.homePosters.push(film.poster)
    if (digital) posters.digitalPosters.push(film.poster)
    posters[group === 'digitalMovies' ? 'digitalMoviePosters' : group + 'Posters'].push(film.poster)
  }
  return { counts, ...posters }
}
