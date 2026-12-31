window.AiraFeatures = [
  ["dot","DOT","dot"],["team","Spaces","space",null,"/spaces"],
  ["business","Business","wallet",null,"/tracker"],
  ["image","Images","image","imageGen"],["library","Library","book"],["apps","Apps","grid"],
  ["research","Deep research","scope","search"],["codelab","Codex","code"],
  ["gpts","Explore GPTs","agent"],["tasks","Tasks","check"],["canvas","Canvas","pen"],
  ["study","Study and learn","brain"],["shopping","Shopping research","shop","search"],
  ["agents","Agents","agent"],["docs","Files","doc",null,"#/files"],
  ["plugins","Plugins","plug"],["builder","Sites","grid"],["reminders","Scheduled","bell"],["maps","Maps","map"],
  ["personalization","Personalization","sliders"],["settings","Settings","cog"],
  ["projects","Projects","folder"]
].map(([id,label,symbol,provider,href])=>({
  id,label,symbol,provider,href:href||"#/"+id,
  account:["library","research","gpts","tasks","canvas","shopping","docs","personalization"].includes(id),
  placement:["dot","team","business","agents","plugins"].includes(id)?"pinned":id==="projects"?"group":"more"
}));
