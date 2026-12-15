export function Player({ id, onFailure }: { id: string; onFailure?: () => void }) {
  return <iframe title="Video YouTube" onError={onFailure} allowFullScreen allow="autoplay; encrypted-media; picture-in-picture"
    referrerPolicy="strict-origin-when-cross-origin" style={{width:'100%',height:'100%',border:0}}
    src={'https://www.youtube.com/embed/'+id+'?playsinline=1&autoplay=1'} />;
}
