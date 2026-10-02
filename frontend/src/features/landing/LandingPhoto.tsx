import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react'

/** Evita mostrar la foto antes de que el navegador termine de decodificarla. */
export function LandingPhoto({ className = '', ...props }: ImgHTMLAttributes<HTMLImageElement>) {
  const imageRef = useRef<HTMLImageElement>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const image = imageRef.current
    if (!image) return
    let disposed = false
    const reveal = async () => {
      try { await image.decode?.() } catch { return }
      if (!disposed && image.naturalWidth > 0) setReady(true)
    }
    image.addEventListener('load', reveal)
    // La imagen puede venir de caché antes de que se registre el evento.
    if (image.complete && image.naturalWidth > 0) void reveal()
    return () => {
      disposed = true
      image.removeEventListener('load', reveal)
    }
  }, [props.src])

  return <img {...props} ref={imageRef} className={`landing__photo ${className}`} data-ready={ready} />
}
