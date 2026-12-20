"""Import the local artwork and build parameterized surface shaders reproducibly."""
from pathlib import Path
import unreal as ue

path = "/Game/Court"
project = Path(ue.Paths.convert_relative_path_to_full(ue.Paths.project_dir()))
art = project / "assets" / "art"
tiles = project / "Intermediate" / "CourtArt"
lib = ue.EditorAssetLibrary
ed = ue.MaterialEditingLibrary
tools = ue.AssetToolsHelpers.get_asset_tools()

tasks = []
for image in [*sorted(art.glob("*.png")), tiles / "front_tile.png", tiles / "back_tile.png",
              tiles / "grain_data.png", tiles / "patina_data.png", tiles / "hall.hdr"]:
    task = ue.AssetImportTask()
    task.set_editor_property("automated", True)
    task.set_editor_property("replace_existing", True)
    task.set_editor_property("filename", str(image))
    task.set_editor_property("destination_path", path)
    task.set_editor_property("save", True)
    tasks.append(task)
tools.import_asset_tasks(tasks)
for name in "atlas walnut night avondale bearh drave gantis halvern naghar front_tile back_tile hall".split():
    assert lib.does_asset_exist(path + "/" + name), name
assert isinstance(lib.load_asset(path + "/hall"), ue.TextureCube), "hall.hdr must be a TextureCube"
for name in ("grain_data", "patina_data"):
    texture = lib.load_asset(path + "/" + name)
    texture.set_editor_property("srgb", False)
    texture.set_editor_property("compression_settings", ue.TextureCompressionSettings.TC_MASKS)
    assert lib.save_loaded_asset(texture, False)

def surface(name, roughness, metallic, emission, textured=False, shield=False):
    asset = path + "/" + name
    m = lib.load_asset(asset) if lib.does_asset_exist(asset) else tools.create_asset(
        name, path, ue.Material, ue.MaterialFactoryNew())
    ed.delete_all_material_expressions(m)
    m.set_editor_property("two_sided", True)

    def node(cls, x, y, **params):
        n = ed.create_material_expression(m, getattr(ue, "MaterialExpression" + cls), x, y)
        for key, value in params.items():
            n.set_editor_property(key, value)
        return n

    def link(a, b, pin, output=""):
        assert ed.connect_material_expressions(a, output, b, pin), (name, pin)

    def result(source, prop):
        assert ed.connect_material_property(source, "", getattr(ue.MaterialProperty, "MP_" + prop)), prop

    base = node("VertexColor", -1100, -100)
    if textured:
        tex = node("TextureSampleParameter2D", -1100, 150, parameter_name="Artwork",
                   texture=lib.load_asset(path + ("/drave" if shield else "/walnut")))
        if shield:
            # Only the transparent crest is inset. The map fills the surface.
            scale = 1 / 0.85
            uv = node("TextureCoordinate", -1840, 150, u_tiling=scale, v_tiling=scale)
            center = node("Add", -1610, 150, const_b=(1 - scale) / 2)
            clamp = node("Saturate", -1380, 150)
            link(uv, center, "A")
            link(center, clamp, "")
            link(clamp, tex, "UVs")
            paper = node("TextureSampleParameter2D", -1420, -520, parameter_name="Parchment",
                         texture=lib.load_asset(path + "/front_tile"))
            contrast = node("ScalarParameter", -1420, -190, parameter_name="InkContrast", default_value=1.0)
            ink = node("Power", -1080, -380)
            link(paper, ink, "Base", "RGB")
            link(contrast, ink, "Exp")
            mix = node("LinearInterpolate", -690, 0)
            link(ink, mix, "A")
            link(tex, mix, "B", "RGB")
            link(tex, mix, "Alpha", "A")
        else:
            mix = node("Multiply", -690, 0)
            link(tex, mix, "A", "RGB")
            link(base, mix, "B")
        base = mix
    result(base, "BASE_COLOR")
    emit = node("Multiply", -320, 220, const_b=emission)
    link(base, emit, "A")
    result(emit, "EMISSIVE_COLOR")
    finish = node("Constant", -550, 440, r=roughness)
    if shield:
        # Polished enamel over comparatively matte, printed parchment.
        varnish = node("LinearInterpolate", -320, 405, const_b=.29)
        link(finish, varnish, "A")
        link(tex, varnish, "Alpha", "A")
        finish = varnish
    if name in ("M_Oak", "M_Gold", "M_Enamel", "M_Paper"):
        tiling, relief = {"M_Oak": (3.0, .65), "M_Enamel": (1., .34),
                          "M_Gold": (1., .56), "M_Paper": (5., .25)}[name]
        data = "/grain_data" if name == "M_Oak" else "/patina_data"
        coords = node("TextureCoordinate", -1790, 790, u_tiling=tiling, v_tiling=tiling)
        grain = node("TextureSample", -1540, 790, texture=lib.load_asset(path+data),
                     sampler_type=ue.MaterialSamplerType.SAMPLERTYPE_MASKS)
        link(coords, grain, "UVs")
        slope = node("ComponentMask", -1260, 700, r=True, g=True)
        link(grain, slope, "", "RGB")
        centered = node("Subtract", -1040, 740, const_b=.5)
        link(slope, centered, "A")
        strength = node("Multiply", -836, 790, const_b=relief)
        link(centered, strength, "A")
        normal = node("DeriveNormalZ", -630, 790)
        link(strength, normal, "")
        result(normal, "NORMAL")
        cavity = node("Multiply", -650, 1130, const_b=1.)
        link(grain, cavity, "A", "A")
        result(cavity, "AMBIENT_OCCLUSION")
        deviation = node("Subtract", -980, 950, const_b=.54)
        link(grain, deviation, "A", "B")
        polish = node("Multiply", -720, 965, const_b=.36)
        link(deviation, polish, "A")
        combined = node("Add", -140, 570)
        link(finish, combined, "A")
        link(polish, combined, "B")
        finish = combined
    result(finish, "ROUGHNESS")
    result(node("Constant", -340, 560, r=metallic), "METALLIC")
    ed.recompile_material(m)
    assert lib.save_loaded_asset(m, False)

surface("M_Oak", 0.39, 0.015, 0.012, True)
surface("M_Paper", 0.71, 0, 0.035, True)
surface("M_Enamel", 0.58, 0.02, 0.044, True, True)
surface("M_Vertex", 0.47, 0.04, 0.017)
surface("M_Gold", 0.255, 0.84, 0.015)
surface("M_Glow", 0.65, 0, 3.5)
ue.log("REGICIDA_MATERIALS_READY")
