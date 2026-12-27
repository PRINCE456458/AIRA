window.AiraFeatures = [
  ["image","Images","image","imageGen"],["library","Library","book"],["apps","Apps","grid"],
  ["research","Deep research","scope","search"],["codelab","Codex","code"],
  ["gpts","Explore GPTs","agent"],["tasks","Tasks","check"],["canvas","Canvas","pen"],
  ["study","Study and learn","brain"],["shopping","Shopping research","shop","search"],
  ["agents","Agent mode","space"],["docs","Files","doc"],["dot","Voice","mic"],
  ["personalization","Personalization","sliders"],["settings","Settings","cog"],
  ["projects","Projects","folder"],["team","Spaces","space",null,"/spaces"],
  ["business","Business","wallet",null,"/tracker"],["plugins","Plugins","plug"],
  ["builder","Sites","grid"],["reminders","Scheduled","bell"],["maps","Maps","map"]
].map(([id,label,symbol,provider,href],i)=>({
  id,label,symbol,provider,href:href||"#/"+id,
  account:["library","research","gpts","tasks","canvas","shopping","docs","personalization"].includes(id),
  placement:i<3?"pinned":i<15?"more":id==="projects"?"group":"hidden"
}));
