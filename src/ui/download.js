// Gives the player a file to keep: text or a picture made in the page.
export function download(what, name, type = 'application/json') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(what instanceof Blob ? what : new Blob([what], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
