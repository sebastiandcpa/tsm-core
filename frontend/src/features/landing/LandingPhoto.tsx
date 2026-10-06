import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react'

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
    if (image.complete && image.naturalWidth > 0) void reveal()
    return () => {
      disposed = true
      image.removeEventListener('load', reveal)
    }
  }, [props.src])

  return <img {...props} ref={imageRef} className={`landing__photo ${className}`} data-ready={ready} />
}
