
<!-- Spotify Pop-out Player Button 1DB954-->
<!--<button id="spotify-popout-btn" type="button" onclick="openSpotifyPlayer()" style="
    background-color: #062F22; 
    color: white; 
    border: none; 
    padding: 10px 20px; 
    font-size: 14px; 
    font-weight: bold; 
    border-radius: 20px; 
    cursor: pointer; 
    display: inline-flex; 
    align-items: center; 
    box-shadow: 0 4px 6px rgba(0,0,0,0.1);
    transition: background-color 0.2s;
">
    <span style="margin-right: 8px; font-size: 16px;">&#9835;</span> Open Forum Playlist For Continuous Playing
</button>

<script>
function openSpotifyPlayer() {
    // REPLACE THE URL BELOW WITH YOUR ACTUAL SPOTIFY PLAYLIST LINK
    var playlistUrl = "https://open.spotify.com/embed/playlist/37i9dQZF1E4ojzky4CGU5z?utm_source=generator&si=14dbc504a4dc4176"; 
    
    // Configures a clean, small pop-up window without address or toolbars
    var windowFeatures = "width=400,height=600,scrollbars=no,resizable=yes,status=no,location=no,toolbar=no,menubar=no";
    
    window.open(playlistUrl, "SpotifyForumPlayer", windowFeatures);
}

// Optional hover effect
document.getElementById('spotify-popout-btn').addEventListener('mouseover', function() {
    this.style.backgroundColor = '#006B3F';
});
document.getElementById('spotify-popout-btn').addEventListener('mouseout', function() {
    this.style.backgroundColor = '#062F22';
});
</script>


<iframe data-testid="embed-iframe" style="border-radius:12px" src="https://open.spotify.com/embed/playlist/37i9dQZF1E4ojzky4CGU5z?utm_source=generator&si=14dbc504a4dc4176" width="100%" height="352" frameBorder="0" allowfullscreen="" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy">
</iframe>
-->
