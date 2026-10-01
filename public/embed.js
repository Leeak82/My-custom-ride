(function () {
  var script = document.currentScript
  if (!script) return
  var slug = script.getAttribute("data-shop")
  if (!slug) return
  var origin = new URL(script.src).origin
  var frame = document.createElement("iframe")
  frame.src = origin + "/embed/" + encodeURIComponent(slug)
  frame.title = "My Custom Ride visualizer"
  frame.style.width = "100%"
  frame.style.height = script.getAttribute("data-height") || "820px"
  frame.style.border = "0"
  frame.style.borderRadius = "16px"
  script.parentNode.insertBefore(frame, script.nextSibling)
})()
