import { redirect } from 'next/navigation';

export default function PlaylistsRedirectPage() {
  redirect('/cadastros/media?tab=playlists');
}
