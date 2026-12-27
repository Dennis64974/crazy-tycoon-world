# Alien_Cyclop remake (@remake-d): same skeleton + Alien_Idle clip (copied byte-for-byte); body subdivided once (smoother
# silhouette), two-tone vertex gradient (deep blue back, pale cyan belly), glowing amber eye with a slit pupil on the Eye bone.
# Run: python3 Alien_Cyclop.py <src.gltf> <dst.gltf>
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); import alien, graft, bmesh
from mathutils import Matrix
M = graft.M
def extras(o, joints):
    def pupil(bm):
        bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=0.1)
        bmesh.ops.scale(bm, vec=(0.38, 0.3, 1.0), verts=bm.verts); bmesh.ops.translate(bm, vec=(0, -0.632, 0.54), verts=bm.verts)
    alien.add_part(o, pupil, 'Eye', 'M_Alien_Pupil')
n = alien.remake(sys.argv[1], sys.argv[2], {
    'M_Alien_Eyes': M('M_Alien_Eyes', '#fde68a', 0.25, 0, '#f59e0b', 1.4),
    'M_Alien_Body_Blue': M('M_Alien_Body_Blue', '#ffffff', 0.55),
    'M_Alien_Pupil': M('M_Alien_Pupil', '#0b0f1a', 0.15)},
    subdiv=1, tone={'M_Alien_Body_Blue': ('#2d4fa8', '#86cfe6')}, extras=extras, cavity=5.0)
print('TRIS', n)
