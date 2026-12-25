const output=document.getElementById("text");
try {output.textContent=decodeURIComponent(location.hash.slice(1,28001))||"Empty snapshot."} catch {output.textContent="Invalid snapshot."}