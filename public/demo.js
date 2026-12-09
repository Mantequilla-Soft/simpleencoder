import { openEncoder } from '/sdk/simpleencode.js'

const $ = (id) => document.getElementById(id)
const log = (msg) => { $('log').textContent = msg }
let picked = null
// ?hw=0 or ?hw=1 starts the popup with hardware acceleration off or on.
const hw = new URLSearchParams(location.search).get('hw')
const ENGINES = { gpu: 'the graphics chip', browser: 'the browser encoder', ffmpeg: 'ffmpeg' }

$('pick').addEventListener('change', (e) => {
  picked = e.target.files[0] || null
  $('withFile').disabled = !picked
  if (picked) log(`Picked ${picked.name} (${(picked.size / 1048576).toFixed(1)} MB)`)
})

async function run(file) {
  $('bar').style.width = '0'
  try {
    // openEncoder opens the window synchronously, inside this click.
    const { file: out, encoded, originalSize, engine } = await openEncoder({
      file,
      url: `${location.origin}/`,
      hardware: hw === '1' ? true : hw === '0' ? false : undefined,
      onProgress: ({ progress }) => { if (progress != null) $('bar').style.width = `${Math.round(progress * 100)}%` },
    })
    $('bar').style.width = '100%'
    const before = originalSize ?? file?.size
    log(`Got back ${out.name}: ${(out.size / 1048576).toFixed(2)} MB` +
      (before ? ` (was ${(before / 1048576).toFixed(2)} MB)` : '') +
      (encoded ? `, encoded with ${ENGINES[engine] || 'an unknown engine'}` : ', the original (encoding did not make it smaller)') +
      '\nA real integration would now hand this File to its upload flow.')
    $('out').src = URL.createObjectURL(out)
    $('out').hidden = false
  } catch (err) {
    log(`Stopped: ${err.code || err.name}: ${err.message}`)
  }
}

$('withFile').addEventListener('click', () => run(picked))
$('noFile').addEventListener('click', () => run(null))
