import { ALBUMS, getAlbum, getChapter, normalizeTrackPath, type AlbumId } from '../../config/albums'
import type { RenderedTrack, RelatedTrackRef } from '../../scripts/lib/schema'
import rawTracks from '../generated/tracks.json'

export const allTracks: RenderedTrack[] = rawTracks as RenderedTrack[]

export function getTracksByAlbum(albumId: AlbumId): RenderedTrack[] {
  return allTracks.filter((track) => track.frontmatter.album === albumId)
}

export function getTrackByParams(
  album: string,
  chapter: string,
  slug: string,
): RenderedTrack | undefined {
  const route = normalizeTrackPath(`/${album}/${chapter}/${slug}/`)
  return allTracks.find((track) => track.routePath === route)
}

export function getTrackByRoute(routePath: string): RenderedTrack | undefined {
  const normalized = normalizeTrackPath(routePath)
  return allTracks.find((track) => track.routePath === normalized)
}

export function getLatestTracks(limit = 6): RenderedTrack[] {
  return allTracks.slice(0, limit)
}

export function getAlbumTitle(albumId: AlbumId): string {
  return getAlbum(albumId)?.title ?? albumId
}

export function getChapterTitle(albumId: AlbumId, chapterId: string): string {
  return getChapter(albumId, chapterId)?.title ?? chapterId
}

export function getAllBidirectionalLinks(track: RenderedTrack): {
  outgoing: RelatedTrackRef[]
  incoming: RelatedTrackRef[]
} {
  return {
    outgoing: track.relatedTrackRefs,
    incoming: track.referencedBy,
  }
}

export { ALBUMS }
